import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { REPORT_TYPES } from "@/lib/assignment-types";
import { PRESENTATION_MINUTES } from "@/lib/assignment-workspace";
import { tryGetOwnerId } from "@/lib/auth";
import {
  BookReviewOutput,
  ChecklistOutput,
  type ChecklistOutputT,
  ExamCramOutput,
  type ExamCramOutputT,
  PresentationOutput,
  type PresentationOutputT,
  ReportStructureOutput,
  type ReportStructureOutputT,
} from "@/lib/schemas";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { BookReviewResultView } from "../../tools/book-review/wizard";
import { ExamCramResultCard } from "../../tools/exam-cram/wizard";
import { PresentationResultCard } from "../../tools/presentation/wizard";
import { ReportChecklistResultCard } from "../../tools/report-checklist/wizard";
import { ReportStructureResultCard } from "../../tools/report-structure/wizard";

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
          <ResultBody tool={tool} payload={payload} />
        </div>
      </AppleShell>
    </div>
  );
}

function ResultBody({ tool, payload }: { tool: string; payload: Record<string, unknown> }) {
  if (tool === "presentation") {
    const output = parseOutput(PresentationOutput, payload.output);
    if (!output) return <UnavailableNotice tool={tool} />;
    return (
      <PresentationResultCard
        output={output as PresentationOutputT}
        topic={asString(payload.topic) ?? "(주제 없음)"}
        durationMin={asDuration(payload.durationMin) ?? 10}
        audience={asAudience(payload.audience) ?? "동기"}
        goal={asGoal(payload.goal) ?? "이해"}
      />
    );
  }

  if (tool === "book-review") {
    // Old records may carry an older model watermark; the view always shows the current one.
    const output = parseOutput(BookReviewOutput, payload.output);
    if (!output) return <UnavailableNotice tool={tool} />;
    return <BookReviewResultView output={output} />;
  }

  if (tool === "wizard-cram") {
    const output = parseOutput(ExamCramOutput, payload.output);
    if (!output) return <UnavailableNotice tool={tool} />;
    return <ExamCramResultCard output={output as ExamCramOutputT} />;
  }

  if (tool === "report-checklist") {
    const output = parseOutput(ChecklistOutput, payload.output);
    if (!output) return <UnavailableNotice tool={tool} />;
    return <ReportChecklistResultCard output={output as ChecklistOutputT} />;
  }

  if (tool === "report-structure") {
    const output = parseOutput(ReportStructureOutput, payload.output);
    if (!output) return <UnavailableNotice tool={tool} />;
    return (
      <ReportStructureResultCard
        output={output as ReportStructureOutputT}
        topic={asString(payload.topic) ?? "(주제 없음)"}
        reportType={asReportType(payload.reportType) ?? "분석"}
        targetPages={typeof payload.targetPages === "number" ? payload.targetPages : 4}
        audience={asReportAudience(payload.audience) ?? "교수님"}
      />
    );
  }

  return <UnavailableNotice tool={tool} />;
}

function asReportType(value: unknown) {
  return REPORT_TYPES.find((type) => type === value);
}

function asReportAudience(v: unknown): "교수님" | "조교" | "학우 발표용" | null {
  if (v === "교수님" || v === "조교" || v === "학우 발표용") return v;
  return null;
}

function UnavailableNotice({ tool }: { tool: string }) {
  return (
    <div className="rounded-[18px] bg-white px-7 py-12 text-center">
      <p
        className="text-[18px] wght-620 text-[var(--color-apple-ink)]"
        style={{ letterSpacing: "-0.012em" }}
      >
        이 기록은 다시 열 수 없어요
      </p>
      <p
        className="mx-auto mt-3 max-w-[420px] text-[13px] leading-[1.6] wght-450 text-[var(--color-apple-muted)]"
        style={{ letterSpacing: "-0.012em" }}
      >
        {tool === "chat-free"
          ? "코치 챗 응답은 저장되지 않아요. 챗 페이지에서 다시 물어봐 주세요."
          : "결과 데이터를 찾을 수 없어요. 도구 페이지에서 새로 만들어 주세요."}
      </p>
      <Link
        href={tool === "chat-free" ? "/dashboard/chat" : "/dashboard/tools"}
        className="mt-7 inline-flex h-[44px] items-center rounded-full bg-[var(--color-apple-action)] px-6 text-[14px] wght-560 text-on-accent transition-all hover:bg-[var(--color-apple-action-hover)]"
      >
        {tool === "chat-free" ? "코치 챗 열기" : "도구로 가기"} →
      </Link>
    </div>
  );
}

// ─── parsers ────────────────────────────────

import type { ZodType } from "zod";

function parseOutput<T>(schema: ZodType<T>, raw: unknown): T | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function asString(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

function asDuration(value: unknown): number | null {
  const parsed = PRESENTATION_MINUTES.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function asAudience(v: unknown): "교수님" | "동기" | "신입생" | "외부" | null {
  if (v === "교수님" || v === "동기" || v === "신입생" || v === "외부") return v;
  return null;
}

function asGoal(v: unknown): "이해" | "설득" | "공유" | "토론 유도" | null {
  if (v === "이해" || v === "설득" || v === "공유" || v === "토론 유도") return v;
  return null;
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
