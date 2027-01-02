import { type NextRequest, NextResponse } from "next/server";
import { safeAuthRedirect, withNext } from "@/lib/auth-redirect";
import { getProfile } from "@/lib/data/profile";
import { requiresMfa } from "@/lib/mfa";
import { getServerSupabase } from "@/lib/supabase/server";

/**
 * Google OAuth 콜백 — code를 세션으로 교환하고 온보딩 여부에 따라 라우팅.
 *
 * - 신규 사용자 (profile.university 비어있음) → /onboarding
 * - 기존 사용자 → /dashboard 또는 next 파라미터
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const next = safeAuthRedirect(url.searchParams.get("next"));
  const errorParam = url.searchParams.get("error_description") ?? url.searchParams.get("error");

  if (errorParam) {
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(errorParam)}`, url.origin),
    );
  }

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=인증+코드가+없어요", url.origin));
  }

  // Started in the desktop app or the native mobile app (both send desktop=1): this page is
  // open in the system browser, but the PKCE verifier cookie lives in the app window/WebView.
  // Hand the code to the app instead of exchanging it here; without that cookie the code is
  // useless to anyone else.
  if (url.searchParams.get("desktop") === "1") return desktopHandoff(code, next);

  const supabase = await getServerSupabase();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    // The verifier cookie lives on the origin that started the login. It is missing
    // when Google returns to a different address (for example a preview link).
    const message =
      error?.code === "pkce_code_verifier_not_found"
        ? "로그인을 시작한 주소와 다른 주소로 돌아와서 마무리하지 못했어요. 여기서 한 번 더 로그인해 주세요"
        : (error?.message ?? "로그인을 완료하지 못했어요");
    const loginUrl = new URL("/login", url.origin);
    loginUrl.searchParams.set("error", message);
    if (url.searchParams.has("next")) loginUrl.searchParams.set("next", next);
    return NextResponse.redirect(loginUrl);
  }

  if (await requiresMfa(supabase, data.user)) {
    return NextResponse.redirect(new URL(`/auth/mfa?next=${encodeURIComponent(next)}`, url.origin));
  }
  const profile = await getProfile(data.user.id);
  // First visit: consent and school come first, and the page they wanted waits behind them.
  const target = profile?.onboarded ? next : withNext("/onboarding", next);
  return NextResponse.redirect(new URL(target, url.origin));
}

const DESKTOP_CODE = /^[A-Za-z0-9._~-]{8,512}$/;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function desktopHandoff(code: string, next: string) {
  if (!DESKTOP_CODE.test(code)) {
    return NextResponse.json({ error: "잘못된 인증 코드예요" }, { status: 400 });
  }
  const appUrl = `archcampus://auth/callback?code=${encodeURIComponent(code)}&next=${encodeURIComponent(next)}`;
  const href = escapeHtml(appUrl);
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0;url=${href}">
<title>arch-campus 앱으로 돌아가요</title>
<style>body{font-family:-apple-system,BlinkMacSystemFont,"Pretendard",sans-serif;background:#f5f5f7;color:#1d1d1f;display:grid;place-items:center;min-height:100vh;margin:0}
main{text-align:center;padding:32px}h1{font-size:20px;font-weight:650;margin:0 0 8px}p{color:#6e6e73;font-size:14px;margin:0 0 20px}
a{display:inline-block;background:#0071e3;color:#fff;text-decoration:none;border-radius:999px;padding:10px 20px;font-size:14px;font-weight:600}</style>
</head><body><main><h1>로그인을 마쳤어요</h1><p>arch-campus 앱으로 돌아가면 로그인이 이어져요. 이 창은 닫아도 돼요</p>
<a href="${href}">arch-campus 앱 열기</a></main></body></html>`;
  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
