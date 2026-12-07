// Google sign-in runs in the system browser (Google blocks sign-in and passkeys
// inside embedded app windows). The browser hands the one-time code back through
// archcampus://auth/callback, and the app finishes the exchange in its own window,
// where the PKCE verifier cookie lives.

const PROTOCOL = "archcampus";
const CODE = /^[A-Za-z0-9._~-]{8,512}$/;

/** OAuth start pages that should open in the system browser, not the app window. */
function isOAuthStart(url) {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname.endsWith(".supabase.co") &&
      parsed.pathname === "/auth/v1/authorize"
    );
  } catch {
    return false;
  }
}

function safeNext(value) {
  if (!value?.startsWith("/") || value.startsWith("//")) return "/dashboard";
  const unsafe = [...value].some(
    (char) => char === "\\" || char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
  );
  return unsafe ? "/dashboard" : value;
}

/**
 * @returns {null | {code: string, next: string}}
 */
function parseAuthLink(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== `${PROTOCOL}:` || parsed.hostname !== "auth") return null;
  if (parsed.pathname !== "/callback") return null;
  const code = parsed.searchParams.get("code") ?? "";
  if (!CODE.test(code)) return null;
  return { code, next: safeNext(parsed.searchParams.get("next")) };
}

/** The app-window URL that finishes sign-in on our own origin. */
function callbackUrl(origin, { code, next }) {
  const target = new URL("/auth/callback", origin);
  target.searchParams.set("code", code);
  target.searchParams.set("next", next);
  return target.toString();
}

function findAuthLink(argv) {
  return argv.find((arg) => typeof arg === "string" && arg.startsWith(`${PROTOCOL}://`)) ?? null;
}

module.exports = { PROTOCOL, isOAuthStart, parseAuthLink, callbackUrl, findAuthLink };
