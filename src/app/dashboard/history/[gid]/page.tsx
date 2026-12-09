import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { SavedWizardResult } from "@/components/saved-wizard-result";
import { tryGetOwnerId } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * `/dashboard/history/[gid]` — 위저드 결과 재방문 페이지.
 *
 * generation row의 payload에서 input과 output을 꺼내서, 그 위저드의 ResultCard를
 * 그대로 다시 그린다. 결과는 generations 테이블에 영속화돼있으니 별도 저장 X.
 *
 * 지원 tool:
 *   - presentation → PresentationResultCard
 *   - wizard-cram → ExamCramResultCard
 *   - report-checklist → ReportChecklistResultCard
 *
 * 그 외 tool은 안내만 표시. 자료 기반 tool(summarize·quiz)은 activity의 href가 자료 페이지로
 * 직접 보내므로 여기까지 안 옴.
 */
export default async function HistoryDetailPage({ params }: { params: Promise<{ gid: string }> }) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const { gid } = await params;

  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("generations")
    .select("id, tool, status, payload, created_at")
    .eq("id", gid)
    .eq("owner_id", ownerId)
    .maybeSingle();

  if (error || !data) notFound();

  const tool = data.tool;
  const payload = (data.payload ?? {}) as Record<string, unknown>;
  const createdAtLabel = formatDateTime(data.created_at);

  return (
    <div>
      <AppleShell width="narrow" pb="tall">
        <header className="fade-up flex items-baseline justify-between gap-3">
          <Link
            href="/dashboard/history"
            className="group inline-flex items-baseline gap-1 text-[12px] wght-450 text-[var(--color-apple-muted)] hover:text-[var(--color-apple-ink)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            <span className="transition-transform group-hover:-translate-x-0.5">‹</span>
            기록
          </Link>
          <span className="text-[11px] wght-560 text-[var(--color-apple-muted)]">
            {createdAtLabel}
          </span>
        </header>

        <div className="mt-10 fade-up fade-up-1 sm:mt-14">
          <SavedWizardResult tool={tool} payload={payload} ownerId={ownerId} />
        </div>
      </AppleShell>
    </div>
  );
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  return d.toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    dateStyle: "long",
    timeStyle: "short",
  });
}
