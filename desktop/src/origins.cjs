// Origins whose pages may call the desktop bridge (window.archDesktop).
// Every IPC handler checks the sender against this list; the bridge itself is
// exposed everywhere, so this check is the real guard.

const PRODUCTION_ORIGINS = [
  "https://arch-campus.vercel.app",
  "https://archcampus.kr",
  "https://www.archcampus.kr",
];

const DEV_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"];

function allowedOrigins({ packaged }) {
  return packaged ? PRODUCTION_ORIGINS : [...PRODUCTION_ORIGINS, ...DEV_ORIGINS];
}

function originOf(url) {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

function isAllowedUrl(url, options) {
  const origin = originOf(url);
  return origin !== null && allowedOrigins(options).includes(origin);
}

module.exports = { PRODUCTION_ORIGINS, DEV_ORIGINS, allowedOrigins, isAllowedUrl, originOf };
