import Link from "next/link";
import type { ZodType } from "zod";
import { BookReviewResultView } from "@/app/dashboard/tools/book-review/wizard";
import { ExamCramResultCard } from "@/app/dashboard/tools/exam-cram/wizard";
import { PresentationResultCard } from "@/app/dashboard/tools/presentation/wizard";
import { ReportChecklistResultCard } from "@/app/dashboard/tools/report-checklist/wizard";
import { ReportStructureResultCard } from "@/app/dashboard/tools/report-structure/wizard";
import { REPORT_TYPES } from "@/lib/assignment-types";
import { DraftOutputMode, PRESENTATION_MINUTES } from "@/lib/assignment-workspace";
import { ownWordsStorageKey, ownWordsSyncId } from "@/lib/own-words";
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

/**
 * A saved wizard result drawn with that wizard's own result card, from the generation payload
 * (history page) or a finished job (saved conversation job): `{ ...input, output }`. Body-draft
 * cards keep the student's rewrite on this device under a key shared by every place that shows
 * the same result.
 */
export function SavedWizardResult({
  tool,
  payload,
  ownerId,
}: {
  tool: string;
  payload: Record<string, unknown>;
  ownerId?: string;
}) {
  const draftKey = ownerId ? ownWordsStorageKey(ownerId, tool, payload.output) : undefined;
  const syncId = ownerId ? ownWordsSyncId(tool, payload.output) : undefined;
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
        outputMode={asOutputMode(payload.outputMode)}
        draftKey={draftKey}
        syncId={syncId}
        syncOwnerId={ownerId}
      />
    );
  }

  if (tool === "book-review") {
    // Old records may carry an older model watermark; the view always shows the current one.
    const output = parseOutput(BookReviewOutput, payload.output);
    if (!output) return <UnavailableNotice tool={tool} />;
    return <BookReviewResultView output={output} ownerId={ownerId} />;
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
        outputMode={asOutputMode(payload.outputMode)}
        draftKey={draftKey}
        syncId={syncId}
        syncOwnerId={ownerId}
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

function asOutputMode(value: unknown) {
  const parsed = DraftOutputMode.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}
