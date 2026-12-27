/**
 * 설치형 앱(Windows·Mac) 내려받기 주소. 빌드 때 환경변수로 넣는다.
 * 설치 파일을 GitHub Releases 등에 올린 뒤 아래 값을 Vercel 환경변수에 넣으면 버튼이 열린다.
 * 값이 없으면 "준비 중"으로 보이고 누를 수 없다.
 */
const shared = process.env.NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL || null;

export const DESKTOP_DOWNLOADS = {
  windows: process.env.NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL_WIN || shared,
  /** Apple 칩(M1 이후) Mac용. Intel Mac 주소가 따로 있으면 아래 macIntel에 넣는다. */
  mac: process.env.NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL_MAC || shared,
  macIntel: process.env.NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL_MAC_INTEL || null,
} as const;

/**
 * True when Mac and Windows point at one address (only the shared variable is set).
 * Then it is a release page, not an OS file, and buttons must not claim an OS.
 */
export const DESKTOP_DOWNLOAD_SHARED =
  DESKTOP_DOWNLOADS.mac !== null && DESKTOP_DOWNLOADS.mac === DESKTOP_DOWNLOADS.windows;

export function hasDesktopFile(os: "mac" | "windows") {
  return os === "mac"
    ? Boolean(DESKTOP_DOWNLOADS.mac || DESKTOP_DOWNLOADS.macIntel)
    : Boolean(DESKTOP_DOWNLOADS.windows);
}
