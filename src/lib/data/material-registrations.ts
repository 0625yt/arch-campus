import "server-only";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { JobStatus } from "@/lib/data/jobs";
import type { StudyPeriod } from "@/lib/study-period";
import type { SummaryScope } from "@/lib/summary-scope";
import { getAdminSupabase } from "@/lib/supabase/admin";

export function materialUploadFingerprint(input: {
  mode: "single" | "merged";
  courseId: string | null;
  studyPeriod?: StudyPeriod;
  title: string;
  type: string;
  difficulty: string;
  count: number;
  intentNote: string;
  summaryScope?: SummaryScope;
  sources: Array<{ storagePath: string; filename: string; mimeType: string }>;
}) {
  return createHash("sha256").update(JSON.stringify(input).normalize("NFC")).digest("hex");
}

/** Read-only retry: never enqueue another paid job for an already registered file. */
export async function reuseMaterialRegistration(input: {
  ownerId: string;
  materialId: string;
  fingerprint: string;
  expectQuiz?: boolean;
  legacySingle?: { storagePath: string; filename: string; courseId: string | null };
}) {
  const db = getAdminSupabase();
  const m = await db
    .from("materials")
    .select("storage_path,original_filename,course_id,page_count")
    .eq("owner_id", input.ownerId)
    .eq("id", input.materialId)
    .maybeSingle();
  if (m.error) throw new Error("등록한 자료를 확인하지 못했어요.");
  if (!m.data) return { kind: "conflict" as const };
  const legacy = input.legacySingle;
  const legacyMatches =
    legacy &&
    m.data.storage_path === legacy.storagePath &&
    m.data.original_filename?.normalize("NFC") === legacy.filename.normalize("NFC") &&
    m.data.course_id === legacy.courseId;
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = await db
      .from("jobs")
      .select("id,tool,status,input_params")
      .eq("owner_id", input.ownerId)
      .eq("material_id", input.materialId)
      .in("tool", ["summarize", "quiz"])
      .order("created_at", { ascending: true })
      .limit(100);
    if (r.error) throw new Error("등록한 분석 작업을 확인하지 못했어요.");
    const fingerprint = (j: (typeof r.data)[number]) =>
      j.input_params && typeof j.input_params === "object" && !Array.isArray(j.input_params)
        ? j.input_params.uploadFingerprint
        : undefined;
    const stamped = r.data.some((j) => typeof fingerprint(j) === "string");
    if (stamped && !r.data.some((j) => fingerprint(j) === input.fingerprint))
      return { kind: "conflict" as const };
    if (!stamped && !legacyMatches && r.data.length) return { kind: "conflict" as const };
    const matching = r.data.filter((j) =>
      stamped ? fingerprint(j) === input.fingerprint : legacyMatches,
    );
    const summary = matching.find((j) => j.tool === "summarize"),
      quiz = matching.find((j) => j.tool === "quiz");
    // The first registration made no quiz job because this month's questions were used up.
    const quizSkipped =
      !!summary?.input_params &&
      typeof summary.input_params === "object" &&
      !Array.isArray(summary.input_params) &&
      summary.input_params.skipQuiz === "quota";
    if (
      quiz?.input_params &&
      typeof quiz.input_params === "object" &&
      !Array.isArray(quiz.input_params) &&
      quiz.input_params.mode === "extract-exam" &&
      fingerprint(quiz) === input.fingerprint
    )
      return {
        kind: "reused" as const,
        pageCount: m.data.page_count,
        jobs: { quiz: { id: quiz.id, status: quiz.status as JobStatus } },
      };
    if (
      summary &&
      input.expectQuiz &&
      !quiz &&
      summary.input_params &&
      typeof summary.input_params === "object" &&
      !Array.isArray(summary.input_params) &&
      summary.input_params.uploadQuiz === false
    )
      return { kind: "conflict" as const };
    if (summary && (quiz || quizSkipped || !input.expectQuiz))
      return {
        kind: "reused" as const,
        pageCount: m.data.page_count,
        jobs: {
          summarize: { id: summary.id, status: summary.status as JobStatus },
          ...(quiz ? { quiz: { id: quiz.id, status: quiz.status as JobStatus } } : {}),
        },
      };
    if (attempt < 5) await delay(100);
  }
  return { kind: "pending" as const };
}
