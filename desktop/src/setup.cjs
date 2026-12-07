// First-run setup assistant and the OS permissions the app actually uses:
// the microphone (lecture recording) and notifications (reminders).
const { existsSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

/** System Settings pages, per platform. */
const SETTINGS_URLS = {
  darwin: {
    microphone: "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone",
    notifications: "x-apple.systempreferences:com.apple.Notifications-Settings.extension",
  },
  win32: {
    microphone: "ms-settings:privacy-microphone",
    notifications: "ms-settings:notifications",
  },
};

function settingsUrl(platform, pane) {
  return SETTINGS_URLS[platform]?.[pane] ?? null;
}

/**
 * Which web permission requests to grant. Only arch-campus pages, and for
 * media only the microphone: the app never needs the camera or the screen.
 */
function allowPermission(permission, details, isOurs) {
  if (!isOurs) return false;
  if (permission === "notifications") return true;
  if (permission === "media") {
    const types = details?.mediaTypes ?? [];
    return types.length > 0 && types.every((type) => type === "audio");
  }
  return false;
}

function setupDoneFile(userData) {
  return join(userData, "setup-done");
}

function isSetupDone(userData) {
  return existsSync(setupDoneFile(userData));
}

function markSetupDone(userData) {
  writeFileSync(setupDoneFile(userData), `${new Date().toISOString()}\n`);
}

module.exports = { settingsUrl, allowPermission, isSetupDone, markSetupDone };
