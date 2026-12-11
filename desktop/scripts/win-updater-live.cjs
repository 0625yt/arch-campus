// Windows CI: asks the real update.json whether a newer build exists for an
// old version and downloads + hash-checks the real installer.
const { prepareUpdate } = require("../src/updater.cjs");
(async () => {
  const update = await prepareUpdate({
    currentVersion: "0.0.1",
    exePath: process.execPath,
    platform: "win32",
    arch: "x64",
  });
  if (!update) throw new Error("no update offered for 0.0.1");
  process.stdout.write("update offered\n");
})().catch((e) => {
  process.exitCode = 1;
  throw e;
});
