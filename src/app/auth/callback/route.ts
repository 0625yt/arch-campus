import { type NextRequest, NextResponse } from "next/server";
import { safeAuthRedirect } from "@/lib/auth-redirect";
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
  const target = profile?.onboarded ? next : "/onboarding";
  return NextResponse.redirect(new URL(target, url.origin));
}
