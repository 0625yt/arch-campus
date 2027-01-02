import {
  deleteOfflineData,
  OFFLINE_MAX_IDLE_MS,
  OFFLINE_OWNER_KEY,
  OFFLINE_SEEN_KEY,
} from "./store";

/** Which account last used the app on this device. */
const DEVICE_OWNER_KEY = "arch.device.owner";

/** How this device looks and lays out, not whose it is: kept across sign-out. */
const DEVICE_PREFERENCES = new Set([
  "arch-theme",
  "arch-opening",
  "arch.material.splitView",
  "arch.material.splitView.portrait",
  "arch.material.splitRatio",
  "arch.quiz-settings",
  "arch.desktop-ai.provider",
  "arch.own-ai.enabled",
]);

/**
 * Writing that exists only on this device (own-words rewrites, assignment drafts, custom tools).
 * Its keys carry the account id and only that account reads them, so sign-out keeps them
 * rather than lose a student's unsaved work; "이 기기에 남은 내 글 지우기" removes them.
 */
function isAccountWriting(key: string): boolean {
  return key.startsWith("arch-campus:");
}

function storageKeys(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key) keys.push(key);
  }
  return keys;
}

function removeWhere(drop: (key: string) => boolean) {
  try {
    for (const key of storageKeys()) if (drop(key)) localStorage.removeItem(key);
  } catch {
    // Blocked storage (private mode) holds nothing to remove.
  }
}

/**
 * Sign-out on this device: saved summaries and questions, the offline switch, answers in
 * progress, score calculations and every per-visit draft go. Device preferences stay, and so
 * does the account's own writing (see isAccountWriting).
 * Synchronous for storage so a form submit right after it cannot outrun it.
 */
export function clearAccountDataOnDevice(): Promise<void> {
  removeWhere((key) => !DEVICE_PREFERENCES.has(key) && !isAccountWriting(key));
  try {
    sessionStorage.clear();
  } catch {
    // Same as above.
  }
  return deleteOfflineData();
}

/**
 * Everything this account left here, its own writing included. Other accounts' writing on the
 * same device is theirs and stays. Preferences stay.
 */
export function clearAllAccountDataOnDevice(ownerId: string): Promise<void> {
  removeWhere((key) => isAccountWriting(key) && key.includes(ownerId));
  return clearAccountDataOnDevice();
}

/** How many pieces of the account's own writing are kept only on this device. */
export function accountWritingCount(ownerId: string): number {
  try {
    return storageKeys().filter((key) => isAccountWriting(key) && key.includes(ownerId)).length;
  } catch {
    return 0;
  }
}

export function offlineEnabledFor(ownerId: string): boolean {
  try {
    return localStorage.getItem(OFFLINE_OWNER_KEY) === ownerId;
  } catch {
    return false;
  }
}

export async function setOfflineEnabled(ownerId: string, on: boolean): Promise<void> {
  try {
    if (on) {
      localStorage.setItem(OFFLINE_OWNER_KEY, ownerId);
      localStorage.setItem(OFFLINE_SEEN_KEY, String(Date.now()));
      return;
    }
    localStorage.removeItem(OFFLINE_OWNER_KEY);
  } catch {
    // Without storage there is nothing saved either.
  }
  await deleteOfflineData();
}

/**
 * Runs on every signed-in page. Another account signing in here, or 30 days without opening
 * arch, wipes what the last account left (same rules as sign-out).
 */
export async function guardDevice(ownerId: string, now = Date.now()): Promise<void> {
  let previous: string | null = null;
  let seen = Number.NaN;
  try {
    previous = localStorage.getItem(DEVICE_OWNER_KEY);
    seen = Number(localStorage.getItem(OFFLINE_SEEN_KEY));
  } catch {
    return;
  }
  if (previous && previous !== ownerId) {
    await clearAccountDataOnDevice();
  } else if (Number.isFinite(seen) && seen > 0 && now - seen > OFFLINE_MAX_IDLE_MS) {
    // Offline copies only; the switch stays on and starts saving again from today.
    await deleteOfflineData();
  }
  try {
    localStorage.setItem(DEVICE_OWNER_KEY, ownerId);
    localStorage.setItem(OFFLINE_SEEN_KEY, String(now));
  } catch {
    // Ignore: nothing can be saved here anyway.
  }
}
