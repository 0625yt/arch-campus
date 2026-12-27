import { after, NextResponse } from "next/server";
import { ZodError, z } from "zod";
import { AI_RESERVE_USD } from "@/lib/ai-budget";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { listWrongItems } from "@/lib/data/attempts";
import { markJobDone, markJobError, markJobRunning } from "@/lib/data/jobs";
import { enqueueMeteredJob } from "@/lib/data/metered-jobs";
import { guardRateLimit } from "@/lib/ratelimit";
import { logServerError } from "@/lib/server-log";
import { type ExamCramWrongHint, runExamCram } from "@/lib/services/exam-cram";
import { studentMessage } from "@/lib/student-error";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 300;

const RequestSchema = z.object({
  subject: z.string().min(1).max(120),
  remainingMin: z.coerce.number().int().min(1).max(10000),
  weakSpots: z.string().max(800).optional(),
  materialIds: z.array(z.string().min(1)).min(1).max(8),
});

/**
 * POST /api/wizards/exam-cram — 비동기.
 *
 * jobs 테이블에 wizard-cram 작업 등록 → 즉시 jobId 반환 → after()에서 실행.
 * material_id는 null (자료 N개를 input_params.materialIds에 저장).
 * 같은 사용자가 진행 중인 wizard-cram이 이미 있어도 새 작업으로 만든다
 * (자료 묶음·시간 조합이 매번 다르므로 dedupe X — UNIQUE index도 material_id null이라 빠짐).
 *
 * 폴링: GET /api/jobs/{jobId} 에서 result.output 받기.
 */
export async function POST(req: Request): Promise<NextResponse> {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    }
    throw e;
  }

  const blocked = await guardRateLimit("ai", ownerId, { aiReserveUsd: AI_RESERVE_USD.exam });
  if (blocked) return blocked;

  let body: z.infer<typeof RequestSchema>;
  try {
    const json = await req.json();
    body = RequestSchema.parse(json);
  } catch (e) {
    return NextResponse.json(
      {
        ok: false,
        error: studentMessage(
          e instanceof ZodError ? e.issues[0]?.message : e,
          "입력한 내용을 다시 확인해 주세요.",
        ),
      },
      { status: 400 },
    );
  }

  const admin = getAdminSupabase();
  const { data: materials, error: materialErr } = await admin
    .from("materials")
    .select("id, title, page_count, full_text, summary_keywords")
    .eq("owner_id", ownerId)
    .in("id", body.materialIds);

  if (materialErr) {
    logServerError("[wizards.exam-cram]", materialErr);
    return NextResponse.json(
      { ok: false, error: "자료를 불러오지 못했어요. 잠시 후 다시 시도해 주세요." },
      { status: 500 },
    );
  }
  if (!materials || materials.length === 0) {
    return NextResponse.json(
      { ok: false, error: "선택한 자료가 본인 자료가 아니거나 삭제됐어요" },
      { status: 404 },
    );
  }

  const queued = await enqueueMeteredJob(
    { meter: "exam_prep" },
    {
      ownerId,
      materialId: null, // 위저드는 자료 N개라 단일 material_id가 없음
      tool: "wizard-cram",
      inputParams: {
        subject: body.subject,
        remainingMin: body.remainingMin,
        weakSpots: body.weakSpots ?? null,
        materialIds: body.materialIds,
      },
    },
  );
  if (!queued.ok) return queued.response;
  const { job } = queued;

  after(async () => {
    try {
      if (!(await markJobRunning({ jobId: job.id, ownerId }))) return;

      // 선택한 자료와 연결된 오답을 끌어와 모델에 priority 신호로 전달.
      const allWrong = await listWrongItems({ ownerId, sinceDays: 60, limit: 200 });
      const selectedMaterialIds = new Set(materials.map((m) => m.id));
      const matchedWrong = allWrong.filter(
        (w) => w.materialId !== null && selectedMaterialIds.has(w.materialId),
      );
      const wrongHints = aggregateWrongHints(matchedWrong);

      const result = await runExamCram({
        ownerId,
        subject: body.subject,
        remainingMin: body.remainingMin,
        weakSpots: body.weakSpots,
        materials: materials.map((m) => ({
          id: m.id,
          title: m.title,
          pages: m.page_count,
          fullText: m.full_text ?? "",
          extractedKeywords: m.summary_keywords,
        })),
        wrongHints,
      });

      if (!result.ok) {
        logServerError("[wizards.exam-cram] job failed", result.error);
        await markJobError({
          jobId: job.id,
          ownerId,
          errorMessage: studentMessage(
            result.error,
            "벼락치기 정리를 만들지 못했어요. 다시 시도해 주세요.",
          ),
        });
        return;
      }

      await markJobDone({
        jobId: job.id,
        ownerId,
        result: { output: result.output },
        modelId: result.modelId,
        usage: result.usage,
        costUsd: result.costUsd,
      });
    } catch (e) {
      logServerError("[wizards.exam-cram] job failed", e);
      const msg = studentMessage(e, "벼락치기 정리를 만들지 못했어요. 다시 시도해 주세요.");
      await markJobError({ jobId: job.id, ownerId, errorMessage: msg });
    }
  });

  return NextResponse.json({ ok: true, jobId: job.id, status: "pending" });
}

/**
 * 오답 row를 (자료·퀴즈) 단위로 묶어 priority 힌트로 변환.
 *
 * - 같은 문제를 여러 번 틀렸으면 그 questionId만 한 번 카운트 (uniqueWrongCount).
 * - explanation의 첫 80자를 topicSamples에 모은다 — 단원명 추출 보조.
 */
function aggregateWrongHints(
  items: ReadonlyArray<{
    materialId: string | null;
    quizTitle: string;
    questionId: number;
    explanation: string;
  }>,
): ExamCramWrongHint[] {
  const map = new Map<string, ExamCramWrongHint & { seen: Set<number> }>();
  for (const it of items) {
    const key = `${it.materialId ?? "none"}:${it.quizTitle}`;
    const cur = map.get(key);
    if (cur) {
      if (!cur.seen.has(it.questionId)) {
        cur.seen.add(it.questionId);
        cur.wrongCount++;
      }
      const sample = it.explanation.slice(0, 80);
      if (sample && cur.topicSamples.length < 5 && !cur.topicSamples.includes(sample)) {
        cur.topicSamples.push(sample);
      }
    } else {
      map.set(key, {
        materialId: it.materialId,
        quizTitle: it.quizTitle,
        wrongCount: 1,
        topicSamples: [it.explanation.slice(0, 80)].filter(Boolean),
        seen: new Set([it.questionId]),
      });
    }
  }
  return Array.from(map.values())
    .map(({ seen: _seen, ...rest }) => rest)
    .sort((a, b) => b.wrongCount - a.wrongCount);
}
