const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { settingsUrl, allowPermission, isSetupDone, markSetupDone } = require("../src/setup.cjs");

test("allowPermission grants only the microphone and notifications to our pages", () => {
  assert.equal(allowPermission("media", { mediaTypes: ["audio"] }, true), true);
  assert.equal(allowPermission("notifications", {}, true), true);
  assert.equal(allowPermission("media", { mediaTypes: ["audio", "video"] }, true), false);
  assert.equal(allowPermission("media", { mediaTypes: ["video"] }, true), false);
  assert.equal(allowPermission("media", { mediaTypes: [] }, true), false);
  assert.equal(allowPermission("media", {}, true), false);
  assert.equal(allowPermission("geolocation", {}, true), false);
  assert.equal(allowPermission("display-capture", {}, true), false);
  assert.equal(allowPermission("media", { mediaTypes: ["audio"] }, false), false);
  assert.equal(allowPermission("notifications", {}, false), false);
});

test("settingsUrl opens the right system pane", () => {
  assert.match(
    settingsUrl("darwin", "microphone"),
    /^x-apple\.systempreferences:.*Privacy_Microphone$/,
  );
  assert.equal(settingsUrl("win32", "notifications"), "ms-settings:notifications");
  assert.equal(settingsUrl("linux", "microphone"), null);
  assert.equal(settingsUrl("darwin", "camera"), null);
});

test("setup runs once per install", () => {
  const dir = mkdtempSync(join(tmpdir(), "setup-"));
  assert.equal(isSetupDone(dir), false);
  markSetupDone(dir);
  assert.equal(isSetupDone(dir), true);
});
