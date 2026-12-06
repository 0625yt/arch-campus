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
    args: ["--no-sandbox", "."],
    cwd: require("node:path").join(__dirname, ".."),
    env: {
      ...process.env,
      ARCH_DESKTOP_URL: "http://localhost:3000/",
      ARCH_CLAUDE_PATH: "/tmp/fakeclaude",
    },
  });
  const page = await app.firstWindow();
  await page.waitForLoadState();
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
  // A page on any other origin gets refused.
  await page.goto("http://127.0.0.2:3000/");
  const foreign = await page.evaluate(() => window.archDesktop?.ai.status());
  assert.equal(foreign.code, "forbidden");
  console.log("app check passed: bridge, run, input check, origin guard");
  await app.close();
  srv.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
