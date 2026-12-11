// Windows CI check: launches an INSTALLED arch-campus.exe the way a student would
// and checks the shell end to end (setup window, bridge, claude.cmd detection,
// archcampus:// link handed over by Windows). Needs `playwright-core` installed.
//   node scripts/win-installed-check.cjs <path-to-arch-campus.exe> <screenshot-dir>
const { _electron } = require("playwright-core");
const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const [exe, shotDir = "."] = process.argv.slice(2);
assert.ok(exe && fs.existsSync(exe), `exe not found: ${exe}`);
fs.mkdirSync(shotDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log("[win-check]", ...a);

/** Fake claude where the official npm install puts it: %APPDATA%\npm\claude.cmd */
function installFakeClaude() {
  const dir = path.join(process.env.APPDATA, "npm");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "claude.cmd");
  fs.writeFileSync(
    file,
    [
      "@echo off",
      'if "%1"=="auth" goto auth',
      "more >nul",
      'echo {"type":"result","is_error":false,"result":"summary-ok"}',
      "exit /b 0",
      ":auth",
      "echo {",
      'echo   "loggedIn": true,',
      'echo   "authMethod": "claude.ai"',
      "echo }",
      "exit /b 0",
      "",
    ].join("\r\n"),
  );
  return file;
}

(async () => {
  const fake = installFakeClaude();
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), "arch-ud-"));
  const app = await _electron.launch({
    executablePath: exe,
    args: [`--user-data-dir=${userData}`],
  });
  const findWindow = async (match, label) => {
    for (let i = 0; i < 150; i++) {
      const found = app.windows().find((w) => match(w.url()));
      if (found) return found;
      await sleep(200);
    }
    throw new Error(`window not found: ${label}; have ${app.windows().map((w) => w.url())}`);
  };
  try {
    const setup = await findWindow((u) => u.endsWith("/onboarding/index.html"), "setup");
    await setup.waitForLoadState();
    await setup.screenshot({ path: path.join(shotDir, "setup.png") });
    const state = await setup.evaluate(() => window.archSetup.getState());
    log("setup state", JSON.stringify(state));
    assert.equal(state.ai.installed, true, "claude.cmd should be detected");
    assert.equal(state.ai.loggedIn, true, "multi-line auth status JSON should parse");
    assert.equal(typeof state.loginItem, "boolean");

    const page = await findWindow((u) => u.startsWith("https://archcampus.kr"), "main page");
    await page.waitForLoadState("domcontentloaded");
    log("main page", page.url());
    assert.equal(await page.evaluate(() => typeof window.archSetup), "undefined");
    await setup.evaluate(() => window.archSetup.finish("home")).catch(() => {});
    assert.equal(await page.evaluate(() => typeof window.archDesktop?.ai?.run), "function");
    const status = await page.evaluate(() => window.archDesktop.ai.status());
    assert.deepEqual(status, { ok: true, data: { installed: true, loggedIn: true, authMethod: "claude.ai" } });
    const run = await page.evaluate(() =>
      window.archDesktop.ai.run({ task: "summarize", material: "photosynthesis" }),
    );
    log("run", JSON.stringify(run));
    assert.equal(run.ok && run.data.text, "summary-ok", "claude.cmd run via cmd.exe");
    await page.screenshot({ path: path.join(shotDir, "main.png") });

    // Windows hands the archcampus:// link to a second copy, which forwards it.
    const link = "archcampus://auth/callback?code=abcdefgh12345678&next=/dashboard";
    await app.evaluate(({ webContents }) => {
      globalThis.__navs = [];
      for (const w of webContents.getAllWebContents())
        w.on("did-start-navigation", (_e, url) => globalThis.__navs.push(url));
    });
    const reg = spawn("reg", ["query", "HKCU\\Software\\Classes\\archcampus", "/s"], { stdio: "inherit" });
    await new Promise((r) => reg.on("close", r));
    spawn("powershell.exe", ["-NoProfile", "-Command", `Start-Process '${link}'`], { stdio: "inherit" });
    let landed = false;
    for (let i = 0; i < 100 && !landed; i++) {
      const navs = await app.evaluate(() => globalThis.__navs ?? []);
      landed = navs.some((u) => u.includes("/auth/callback?code=abcdefgh12345678"));
      if (!landed) await sleep(200);
    }
    log("navigations", JSON.stringify(await app.evaluate(() => globalThis.__navs ?? [])));
    log("windows now", JSON.stringify(app.windows().map((w) => w.url())));
    assert.ok(landed, "deep link did not reach the app window");
    log("OK");
  } finally {
    await app.close().catch(() => {});
    fs.rmSync(fake, { force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
