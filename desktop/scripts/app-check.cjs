// Opens the real Electron app against a stand-in page and a fake claude, and
// checks the bridge end to end. Linux CI: xvfb-run -a node scripts/app-check.cjs
const { _electron } = require("playwright");
const http = require("node:http");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const html = `<!doctype html><title>t</title><body>ok</body>`;
const srv = http
  .createServer((_req, r) => {
    r.setHeader("content-type", "text/html");
    r.end(html);
  })
  .listen(3000);
(async () => {
  fs.writeFileSync(
    "/tmp/fakeclaude",
    `#!/bin/sh
if [ "$1" = auth ]; then echo '{"loggedIn":true,"authMethod":"claude.ai"}'; exit 0; fi
cat >/dev/null; echo '{"type":"result","is_error":false,"result":"요약 결과"}'
`,
  );
  fs.chmodSync("/tmp/fakeclaude", 0o755);
  const app = await _electron.launch({
    executablePath: require("../node_modules/electron"),
    args: ["--no-sandbox", ".", `--user-data-dir=${fs.mkdtempSync("/tmp/arch-ud-")}`],
    cwd: require("node:path").join(__dirname, ".."),
    env: {
      ...process.env,
      ARCH_DESKTOP_URL: "http://localhost:3000/",
      ARCH_CLAUDE_PATH: "/tmp/fakeclaude",
    },
  });
  // A fresh profile opens the setup assistant next to the main window.
  const findWindow = async (match) => {
    for (let i = 0; i < 50; i++) {
      const found = app.windows().find((w) => match(w.url()));
      if (found) return found;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error("window not found");
  };
  const setup = await findWindow((url) => url.endsWith("/onboarding/index.html"));
  await setup.waitForLoadState();
  assert.equal(await setup.evaluate(() => typeof window.archDesktop), "undefined");
  const state = await setup.evaluate(() => window.archSetup.getState());
  assert.equal(state.ai.loggedIn, true);
  assert.equal(typeof state.loginItem, "boolean");
  const page = await findWindow((url) => url.startsWith("http://localhost:3000"));
  await page.waitForLoadState();
  assert.equal(await page.evaluate(() => typeof window.archSetup), "undefined");
  // finish() closes the setup window, which ends the evaluate call.
  await setup.evaluate(() => window.archSetup.finish("home")).catch(() => {});
  assert.equal(app.windows().includes(setup), false);
  assert.equal(await page.evaluate(() => typeof window.archDesktop?.ai?.run), "function");
  assert.deepEqual(await page.evaluate(() => window.archDesktop.ai.status()), {
    ok: true,
    data: { installed: true, loggedIn: true, authMethod: "claude.ai" },
  });
  const run = await page.evaluate(() =>
    window.archDesktop.ai.run({ task: "summarize", material: "광합성" }),
  );
  assert.equal(run.ok && run.data.text, "요약 결과");
  const bad = await page.evaluate(() =>
    window.archDesktop.ai.run({ task: "summarize", material: "" }),
  );
  assert.equal(bad.code, "empty_material");
  assert.deepEqual(await page.evaluate(() => window.archDesktop.capabilities), ["generate"]);
  const generated = await page.evaluate(() =>
    window.archDesktop.ai.generate({ prompt: "광합성을 설명해 줘", tier: "light" }),
  );
  assert.equal(generated.ok && generated.data.text, "요약 결과");
  const tooLong = await page.evaluate(() =>
    window.archDesktop.ai.generate({ prompt: "a".repeat(300_000) }),
  );
  assert.equal(tooLong.code, "material_too_long");
  // A page on any other origin gets refused.
  await page.goto("http://127.0.0.2:3000/");
  const foreign = await page.evaluate(() => window.archDesktop?.ai.status());
  assert.equal(foreign.code, "forbidden");
  console.log("app check passed: setup assistant, bridge, run, input check, origin guard");
  await app.close();
  srv.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
