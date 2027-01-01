import { AuthShell } from "@/components/auth-shell";
import { ResetPanel } from "./reset-panel";

export const dynamic = "force-dynamic";

/**
 * 비밀번호 재설정 — 메일 링크 클릭 후 도착.
 *
 * Supabase의 resetPasswordForEmail이 보낸 메일 링크는 hash fragment로 access token을 박는다.
 * 클라이언트(brawer client)가 자동으로 hash를 파싱해서 session으로 등록.
 * 그래서 이 화면은 server에서 세션 검사 X (hash는 서버로 안 옴).
 */
export default function ResetPage() {
  return (
    <AuthShell tower title="새 비밀번호를 만들어 주세요" lead="한 번만 더 적으면 끝이에요.">
      <ResetPanel />
    </AuthShell>
  );
}
