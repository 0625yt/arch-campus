const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, mkdirSync, readdirSync, writeFileSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const {
  MAC_SWAP_SCRIPT,
  compareVersions,
  assetKey,
  pickUpdate,
  download,
  bundlePath,
  canReplace,
  prepareUpdate,
} = require("../src/updater.cjs");

const PREFIX = "https://github.com/0625yt/arch-campus/releases/download/desktop-v";
const body = Buffer.from("new installer bytes");
const sha = createHash("sha512").update(body).digest("hex");

function manifest(version = "0.2.0", file = {}) {
  return {
    version,
    files: {
      "mac-arm64": {
        url: `${PREFIX}${version}/arch-campus-mac-arm64.dmg`,
        sha512: sha,
        size: body.length,
        ...file,
      },
      "windows-x64": {
        url: `${PREFIX}${version}/arch-campus-windows-x64.exe`,
        sha512: sha,
        size: body.length,
        ...file,
      },
    },
  };
}

function fakeFetch(map) {
  return async (url) => {
    const value = map[url];
    if (value === undefined) return { ok: false, status: 404 };
    if (Buffer.isBuffer(value)) {
      return {
        ok: true,
        status: 200,
        body: (async function* () {
          yield value.subarray(0, 5);
          yield value.subarray(5);
        })(),
      };
    }
    return { ok: true, status: 200, json: async () => value };
  };
}

test("compareVersions orders semver numerically", () => {
  assert.equal(compareVersions("0.1.10", "0.1.9"), 1);
  assert.equal(compareVersions("0.1.2", "0.1.2"), 0);
  assert.equal(compareVersions("0.1.2", "1.0.0"), -1);
});

test("assetKey matches published installers only", () => {
  assert.equal(assetKey("darwin", "arm64"), "mac-arm64");
  assert.equal(assetKey("darwin", "x64"), "mac-x64");
  assert.equal(assetKey("win32", "x64"), "windows-x64");
  assert.equal(assetKey("win32", "arm64"), null);
  assert.equal(assetKey("linux", "x64"), null);
});

test("pickUpdate accepts a newer, well-formed entry", () => {
  const update = pickUpdate(manifest(), { currentVersion: "0.1.3", key: "mac-arm64" });
  assert.equal(update.version, "0.2.0");
  assert.equal(update.size, body.length);
});

test("pickUpdate rejects old versions and suspicious entries", () => {
  const opts = { currentVersion: "0.1.3", key: "mac-arm64" };
  assert.equal(pickUpdate(manifest("0.1.3"), opts), null);
  assert.equal(pickUpdate(manifest("0.1.0"), opts), null);
  assert.equal(pickUpdate(manifest("0.2"), opts), null);
  assert.equal(pickUpdate(manifest("0.2.0", { url: "https://evil.example/x.dmg" }), opts), null);
  // An installer from another release cannot pose as this version.
  assert.equal(
    pickUpdate(manifest("0.2.0", { url: `${PREFIX}0.1.0/arch-campus-mac-arm64.dmg` }), opts),
    null,
  );
  assert.equal(
    pickUpdate(
      manifest("0.2.0", { url: `${PREFIX}0.2.0/../0.1.0/arch-campus-mac-arm64.dmg` }),
      opts,
    ),
    null,
  );
  assert.equal(
    pickUpdate(manifest("0.2.0", { url: `${PREFIX}0.2.0/arch-campus-mac-arm64.dmg?x` }), opts),
    null,
  );
  assert.equal(pickUpdate(manifest("0.2.0", { sha512: "abc" }), opts), null);
  assert.equal(pickUpdate(manifest("0.2.0", { size: 0 }), opts), null);
  assert.equal(pickUpdate(manifest("0.2.0", { size: 10 ** 10 }), opts), null);
  assert.equal(pickUpdate(manifest(), { currentVersion: "0.1.3", key: "mac-x64" }), null);
  assert.equal(pickUpdate(null, opts), null);
});

test("download checks size and checksum", async () => {
  const dir = mkdtempSync(join(tmpdir(), "upd-"));
  const update = pickUpdate(manifest(), { currentVersion: "0.1.3", key: "mac-arm64" });
  const ok = await download(update, join(dir, "a"), fakeFetch({ [update.url]: body }));
  assert.deepEqual(readFileSync(ok), body);

  const tampered = Buffer.from("new installer bytez");
  await assert.rejects(
    download(update, join(dir, "b"), fakeFetch({ [update.url]: tampered })),
    /checksum/,
  );
  await assert.rejects(
    download(update, join(dir, "c"), fakeFetch({ [update.url]: Buffer.concat([body, body]) })),
    /larger/,
  );
  await assert.rejects(
    download(update, join(dir, "d"), fakeFetch({ [update.url]: body.subarray(1) })),
    /size/,
  );
  await assert.rejects(download(update, join(dir, "e"), fakeFetch({})), /failed/);
});

test("bundlePath finds the .app around the executable", () => {
  assert.equal(
    bundlePath("/Applications/arch-campus.app/Contents/MacOS/arch-campus"),
    "/Applications/arch-campus.app",
  );
  assert.equal(bundlePath("C:\\\\Program Files\\\\arch-campus.exe"), null);
});

test("canReplace refuses translocated, mounted, or read-only locations", async () => {
  assert.equal(await canReplace(null), false);
  assert.equal(
    await canReplace("/private/var/folders/x/AppTranslocation/abc/d/arch-campus.app"),
    false,
  );
  assert.equal(await canReplace("/Volumes/arch-campus/arch-campus.app"), false);
  const dir = mkdtempSync(join(tmpdir(), "upd-"));
  assert.equal(await canReplace(join(dir, "arch-campus.app")), true);
  assert.equal(await canReplace("/nonexistent-arch/arch-campus.app"), false);
});

test("prepareUpdate on Windows downloads the installer and stops when nothing is newer", async () => {
  const m = manifest();
  const url = m.files["windows-x64"].url;
  const fetchImpl = fakeFetch({ manifest: m, [url]: body });
  const update = await prepareUpdate({
    currentVersion: "0.1.3",
    exePath: "C:\\\\arch-campus.exe",
    manifestUrl: "manifest",
    fetchImpl,
    platform: "win32",
    arch: "x64",
  });
  assert.equal(update.version, "0.2.0");
  assert.equal(typeof update.install, "function");

  const none = await prepareUpdate({
    currentVersion: "0.2.0",
    exePath: "x",
    manifestUrl: "manifest",
    fetchImpl,
    platform: "win32",
    arch: "x64",
  });
  assert.equal(none, null);
  const offline = await prepareUpdate({
    currentVersion: "0.1.3",
    exePath: "x",
    manifestUrl: "missing",
    fetchImpl,
    platform: "win32",
    arch: "x64",
  });
  assert.equal(offline, null);
});

test("prepareUpdate on macOS asks for a manual install when the app cannot be replaced", async () => {
  const update = await prepareUpdate({
    currentVersion: "0.1.3",
    exePath: "/Volumes/arch-campus/arch-campus.app/Contents/MacOS/arch-campus",
    manifestUrl: "manifest",
    fetchImpl: fakeFetch({ manifest: manifest() }),
    platform: "darwin",
    arch: "arm64",
  });
  assert.equal(update.manual, true);
});

// Stand-ins for macOS tools, so the swap script runs the same on Linux and macOS CI.
const fakeBin = mkdtempSync(join(tmpdir(), "bin-"));
writeFileSync(join(fakeBin, "ditto"), '#!/bin/sh\ncp -R "$1" "$2"\n', { mode: 0o755 });
// Test bundles are unsigned; the real codesign check runs on the Mac itself.
writeFileSync(join(fakeBin, "codesign"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });

function swap(dir, { staged = true, pid = "999999" } = {}) {
  const app = join(dir, "arch-campus.app");
  const next = join(dir, "work", "arch-campus.app");
  mkdirSync(app);
  writeFileSync(join(app, "v"), "old");
  mkdirSync(join(dir, "work"));
  if (staged) {
    mkdirSync(next);
    writeFileSync(join(next, "v"), "new");
  }
  try {
    execFileSync(
      "/bin/bash",
      ["-c", MAC_SWAP_SCRIPT, "t", pid, app, next, "0", join(dir, "work")],
      { env: { ...process.env, PATH: `${fakeBin}:${process.env.PATH}` } },
    );
  } catch {
    // A refused swap exits non-zero; the assertions check what was left.
  }
  return app;
}

test("swap script replaces the app and cleans up", () => {
  const dir = mkdtempSync(join(tmpdir(), "upd-"));
  const app = swap(dir);
  assert.equal(readFileSync(join(app, "v"), "utf8"), "new");
  assert.deepEqual(readdirSync(dir), ["arch-campus.app"]);
});

test("swap script keeps the old app when the new one is missing", () => {
  const dir = mkdtempSync(join(tmpdir(), "upd-"));
  const app = swap(dir, { staged: false });
  assert.equal(readFileSync(join(app, "v"), "utf8"), "old");
  assert.deepEqual(readdirSync(dir), ["arch-campus.app"]);
});
