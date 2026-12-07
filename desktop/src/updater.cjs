// In-app updates without a code-signing certificate.
//
// The release workflow publishes update.json next to the installers. The app
// reads it, downloads the installer for this computer, checks its SHA-512, and
// asks the student to restart. electron-updater is not used: on macOS it goes
// through Squirrel, which refuses apps that are not signed with a Developer ID.
//
// macOS: mount the new .dmg, copy the app out, verify its signature, and swap
//        it into place with a small script that runs after the app quits.
// Windows: run the new NSIS installer silently; it relaunches the app.

const { spawn, execFile } = require("node:child_process");
const { createHash } = require("node:crypto");
const { constants, createWriteStream } = require("node:fs");
const { access, mkdtemp, readdir, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { dirname, join, sep } = require("node:path");

const REPO = "0625yt/arch-campus";
const MANIFEST_URL = `https://github.com/${REPO}/releases/latest/download/update.json`;
const ASSET_PREFIX = `https://github.com/${REPO}/releases/download/desktop-v`;
const MAX_DOWNLOAD_BYTES = 400 * 1024 * 1024;
const VERSION = /^\d+\.\d+\.\d+$/;

function compareVersions(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

/** Which installer fits this computer. null when we publish none for it. */
function assetKey(platform = process.platform, arch = process.arch) {
  if (platform === "darwin" && (arch === "arm64" || arch === "x64")) return `mac-${arch}`;
  if (platform === "win32" && arch === "x64") return "windows-x64";
  return null;
}

/**
 * Checks update.json and returns the entry for this computer, or null.
 * @returns {null | {version: string, url: string, sha512: string, size: number}}
 */
function pickUpdate(manifest, { currentVersion, key }) {
  if (!manifest || typeof manifest !== "object") return null;
  const { version, files } = manifest;
  if (typeof version !== "string" || !VERSION.test(version)) return null;
  if (compareVersions(version, currentVersion) <= 0) return null;
  const file = files?.[key];
  if (!file || typeof file.url !== "string" || typeof file.sha512 !== "string") return null;
  // Only installers from this repository's release for exactly this version.
  if (!file.url.startsWith(`${ASSET_PREFIX}${version}/`)) return null;
  if (!/^[a-f0-9]{128}$/.test(file.sha512)) return null;
  const size = Number(file.size);
  if (!Number.isInteger(size) || size <= 0 || size > MAX_DOWNLOAD_BYTES) return null;
  return { version, url: file.url, sha512: file.sha512, size };
}

class UpdateError extends Error {}

/** Streams a download to disk, checking size and SHA-512 on the way. */
async function download(update, dest, fetchImpl = fetch) {
  const response = await fetchImpl(update.url, { redirect: "follow" });
  if (!response.ok || !response.body) throw new UpdateError(`download failed: ${response.status}`);
  const hash = createHash("sha512");
  const out = createWriteStream(dest, { mode: 0o600 });
  let size = 0;
  try {
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > update.size) throw new UpdateError("download larger than expected");
      hash.update(chunk);
      if (!out.write(chunk)) await new Promise((resolve) => out.once("drain", resolve));
    }
  } finally {
    await new Promise((resolve) => out.end(resolve));
  }
  if (size !== update.size) throw new UpdateError("download size mismatch");
  if (hash.digest("hex") !== update.sha512) throw new UpdateError("download checksum mismatch");
  return dest;
}

function run(command, args) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout: 120_000 }, (error, stdout) => {
      if (error) reject(new UpdateError(`${command} failed`));
      else resolve(stdout.trim());
    });
  });
}

/** The .app bundle that holds this executable. */
function bundlePath(exePath) {
  const marker = `.app${sep}Contents${sep}MacOS${sep}`;
  const at = exePath.indexOf(marker);
  return at === -1 ? null : exePath.slice(0, at + 4);
}

/**
 * Whether the running app can be replaced in place. An app opened straight from
 * the disk image or from Downloads runs from a read-only, translocated copy.
 */
async function canReplace(appPath) {
  if (!appPath || appPath.includes("/AppTranslocation/") || appPath.startsWith("/Volumes/")) {
    return false;
  }
  try {
    await access(dirname(appPath), constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** Copies the app out of a downloaded .dmg and checks it before we trust it. */
async function stageMacApp(dmgPath, workDir, { version, bundleId }) {
  const mountPoint = join(workDir, "mnt");
  await run("hdiutil", [
    "attach",
    "-nobrowse",
    "-readonly",
    "-noautoopen",
    "-mountpoint",
    mountPoint,
    dmgPath,
  ]);
  const staged = join(workDir, "arch-campus.app");
  try {
    const app = (await readdir(mountPoint)).find((name) => name.endsWith(".app"));
    if (!app) throw new UpdateError("no app in disk image");
    await run("ditto", [join(mountPoint, app), staged]);
  } finally {
    await run("hdiutil", ["detach", mountPoint, "-force"]).catch(() => {});
  }
  await run("codesign", ["--verify", "--deep", "--strict", staged]);
  const plist = join(staged, "Contents", "Info.plist");
  const id = await run("plutil", ["-extract", "CFBundleIdentifier", "raw", plist]);
  const shortVersion = await run("plutil", [
    "-extract",
    "CFBundleShortVersionString",
    "raw",
    plist,
  ]);
  if (id !== bundleId || shortVersion !== version)
    throw new UpdateError("unexpected app in disk image");
  return staged;
}

/**
 * Shell script that waits for this app to quit, swaps in the new bundle, and
 * optionally opens it. Paths go in as arguments, never into the script text.
 */
const MAC_SWAP_SCRIPT = [
  'pid="$1"; app="$2"; staged="$3"; relaunch="$4"; work="$5"',
  'for _ in $(seq 1 300); do kill -0 "$pid" 2>/dev/null || break; sleep 0.2; done',
  'old="$app.old-$$"',
  'if mv "$app" "$old" && mv "$staged" "$app"; then',
  '  rm -rf "$old" "$work"',
  "else",
  '  [ -d "$old" ] && [ ! -d "$app" ] && mv "$old" "$app"',
  "fi",
  'xattr -dr com.apple.quarantine "$app" 2>/dev/null',
  'if [ "$relaunch" = 1 ]; then open "$app"; fi',
].join("\n");

function startMacSwap({ pid, appPath, staged, relaunch, workDir }) {
  const child = spawn(
    "/bin/bash",
    [
      "-c",
      MAC_SWAP_SCRIPT,
      "arch-swap",
      String(pid),
      appPath,
      staged,
      relaunch ? "1" : "0",
      workDir,
    ],
    { detached: true, stdio: "ignore" },
  );
  child.unref();
}

function startWindowsInstall(installerPath, relaunch) {
  const args = ["--updated", "/S"];
  if (relaunch) args.push("--force-run");
  const child = spawn(installerPath, args, { detached: true, stdio: "ignore", windowsHide: true });
  child.unref();
}

/**
 * Checks for an update and prepares it.
 * @returns {Promise<null | {version: string, install: (relaunch: boolean) => void, manual?: boolean}>}
 */
async function prepareUpdate({
  currentVersion,
  exePath,
  pid = process.pid,
  bundleId = "kr.archcampus.desktop",
  manifestUrl = MANIFEST_URL,
  fetchImpl = fetch,
  platform = process.platform,
  arch = process.arch,
}) {
  const key = assetKey(platform, arch);
  if (!key) return null;
  const response = await fetchImpl(manifestUrl, { redirect: "follow", cache: "no-store" });
  if (!response.ok) return null;
  const update = pickUpdate(await response.json(), { currentVersion, key });
  if (!update) return null;

  if (platform === "darwin") {
    const appPath = bundlePath(exePath);
    if (!(await canReplace(appPath)))
      return { version: update.version, manual: true, install() {} };
    const workDir = await mkdtemp(join(tmpdir(), "arch-campus-update-"));
    try {
      const dmg = await download(update, join(workDir, "update.dmg"), fetchImpl);
      const staged = await stageMacApp(dmg, workDir, { version: update.version, bundleId });
      await rm(dmg, { force: true });
      return {
        version: update.version,
        install: (relaunch) => startMacSwap({ pid, appPath, staged, relaunch, workDir }),
      };
    } catch (error) {
      await rm(workDir, { recursive: true, force: true });
      throw error;
    }
  }

  const workDir = await mkdtemp(join(tmpdir(), "arch-campus-update-"));
  try {
    const installer = await download(update, join(workDir, "arch-campus-setup.exe"), fetchImpl);
    return {
      version: update.version,
      install: (relaunch) => startWindowsInstall(installer, relaunch),
    };
  } catch (error) {
    await rm(workDir, { recursive: true, force: true });
    throw error;
  }
}

module.exports = {
  MANIFEST_URL,
  MAC_SWAP_SCRIPT,
  compareVersions,
  assetKey,
  pickUpdate,
  download,
  bundlePath,
  canReplace,
  prepareUpdate,
  UpdateError,
};
