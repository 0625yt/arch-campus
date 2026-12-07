#!/bin/bash
# arch-campus Mac installer: curl -fsSL https://archcampus.kr/install-mac.sh | bash
# Downloads the latest app from GitHub Releases, checks its SHA-512 against
# update.json, copies it to Applications, and opens it.
set -euo pipefail

REPO="https://github.com/0625yt/arch-campus/releases/latest/download"
say() { printf '\033[1m%s\033[0m\n' "$1"; }
fail() { printf '설치하지 못했어요: %s\n' "$1" >&2; exit 1; }

[ "$(uname -s)" = Darwin ] || fail "이 설치 명령은 Mac 전용이에요."
case "$(uname -m)" in
  arm64) key="mac-arm64" ;;
  x86_64) key="mac-x64" ;;
  *) fail "지원하지 않는 Mac이에요." ;;
esac

work=$(mktemp -d)
mnt="$work/mnt"
cleanup() { hdiutil detach "$mnt" -quiet -force >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT

say "1/4 최신 버전을 확인하고 있어요"
curl -fsSL "$REPO/update.json" -o "$work/update.json"
expected=$(/usr/bin/plutil -extract "files.$key.sha512" raw -o - "$work/update.json") || fail "버전 정보를 읽지 못했어요."
version=$(/usr/bin/plutil -extract version raw -o - "$work/update.json")

say "2/4 arch-campus $version 을 내려받고 있어요"
curl -fL --progress-bar "$REPO/arch-campus-$key.dmg" -o "$work/app.dmg"
actual=$(shasum -a 512 "$work/app.dmg" | cut -d' ' -f1)
[ "$actual" = "$expected" ] || fail "내려받은 파일이 올바르지 않아요. 잠시 뒤 다시 시도해 주세요."

say "3/4 응용 프로그램 폴더에 설치하고 있어요"
dest="${ARCH_INSTALL_DIR:-/Applications}"
[ -w "$dest" ] || { dest="$HOME/Applications"; mkdir -p "$dest"; }
hdiutil attach -nobrowse -readonly -noautoopen -noverify -mountpoint "$mnt" "$work/app.dmg" -quiet
[ -n "${ARCH_INSTALL_DIR:-}" ] || osascript -e 'quit app id "kr.archcampus.desktop"' >/dev/null 2>&1 || true
rm -rf "$dest/arch-campus.app"
ditto "$mnt/arch-campus.app" "$dest/arch-campus.app"

say "4/4 arch-campus를 열고 있어요"
[ "${ARCH_NO_OPEN:-}" = 1 ] || open "$dest/arch-campus.app"
say "설치가 끝났어요. 앱에서 설정 도우미가 안내해 드려요."
