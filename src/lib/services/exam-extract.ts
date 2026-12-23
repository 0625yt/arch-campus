import { logServerError } from "@/lib/server-log";
import "server-only";
import { createHash } from "node:crypto";
import { estimateCost, generate, getModelIdFor, getModelVendor } from "@/lib/claude";
import { logGenerationUsage } from "@/lib/data/generation-log";
import { getJob, type JobView } from "@/lib/data/jobs";
import { ProviderBillingError } from "@/lib/llm-efficiency";
import { assertPastExamSource, readNumberedPastExam } from "@/lib/past-exam";
import { loadPrompt } from "@/lib/prompts";
import {
  type ExamExtractedQuestionT,
  ExamExtractOutput,
  type ExamExtractOutputT,
  hasWatermark,
  parseModelJson,
} from "@/lib/schemas";
import { detectSubject, SUBJECT_LABEL } from "@/lib/subject-detector";
import { buildPlaybookSection } from "@/lib/subject-playbook";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";
import { breakdown } from "@/lib/tokens";

type Json = Database["public"]["Tables"]["quizzes"]["Row"]["questions"];

/**
 * 기출문제 추출 서비스 — type=exam 자료에서 본문에 이미 있는 문제·정답·해설을 그대로 가져온다.
 *
 * 책임:
 *   - 자료 본문 → exam-extract 프롬프트 → Haiku 호출 → Zod 검증 → quizzes 저장
 *     (mode='extracted'로 박아 생성된 문제와 구분)
 *   - generations 기록 (tool='exam-extract')
 * 라우트의 책임:
 *   - 인증, 입력 파싱, 응답 매핑
 *
 * 비용 가드:
 *   - maxTokens 32000 (최대 100문제까지 잘리지 않게)
 *   - Large AI inputs disclose a capped range instead of silently claiming full coverage.
 *
 * 치팅 라인 (CLAUDE.md §4):
 *   - "새 문제 생성" 절대 X — 프롬프트가 강하게 가드
 *   - 정답·해설은 본문에 있는 경우만 채움. 없으면 null
 *   - UI 게이트(B-6)가 사용자 답 입력 전까지 정답 노출 차단
 *   - 워터마크 필수 검증
 */

export type ExamExtractResult =
  | {
      ok: true;
      result: ExamExtractOutputT;
      modelId: string;
      usage: {
        inputTokens: number;
        outputTokens: number;
        cacheReadTokens: number;
        cacheCreationTokens: number;
      };
      costUsd: number;
      tokenBudget: ReturnType<typeof breakdown>;
      /** 생성된 quizzes 행 id (extracted 모드). 풀이 페이지로 redirect할 때 사용. */
      quizId: string | null;
    }
  | {
      ok: false;
      stage: "ai" | "validation" | "db";
      error: string;
    };

export interface ExamExtractInput {
  courseId?: string | null;
  jobExecution?: Pick<JobView, "id" | "retryCount">;
  ownerId: string;
  materialId: string;
  title: string;
  fullText: string;
  sanitizedText: string;
  pageCount: number | null;
}

export async function runExamExtract(input: ExamExtractInput): Promise<ExamExtractResult> {
  const rulePrompt = loadPrompt("exam-extract");
  const dynamicContext = buildDynamicContext({
    title: input.title,
    pageCount: input.pageCount ?? undefined,
    textLength: input.sanitizedText.length,
  });
  const tokenBudget = breakdown({
    rule: rulePrompt,
    dynamic: dynamicContext,
    user: input.sanitizedText,
  });

  // Short but valid single-question papers must remain usable.
  if (input.sanitizedText.trim().length < 10) {
    return {
      ok: false,
      stage: "validation",
      error:
        "자료 본문이 너무 짧아 기출 추출을 시작할 수 없어요. PDF가 이미지 위주라 텍스트 추출이 실패했을 수 있어요. 다른 자료를 올려주세요.",
    };
  }

  const sourceHash = createHash("sha256")
    .update(`past-exam-v3:${input.sanitizedText}`)
    .digest("hex");
  const db = getAdminSupabase();
  const cached = await db
    .from("generations")
    .select("payload,model_id")
    .eq("owner_id", input.ownerId)
    .eq("material_id", input.materialId)
    .eq("tool", "exam-extract")
    .eq("status", "ok")
    .contains("payload", { sourceHash })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const payload = cached.data?.payload;
  if (
    payload &&
    typeof payload === "object" &&
    !Array.isArray(payload) &&
    typeof payload.quizId === "string"
  ) {
    const quiz = await db
      .from("quizzes")
      .select("id,questions,watermark,model_id")
      .eq("id", payload.quizId)
      .eq("owner_id", input.ownerId)
      .eq("material_id", input.materialId)
      .eq("mode", "extracted")
      .maybeSingle();
    if (quiz.data) {
      try {
        const coverage =
          payload.coverage &&
          typeof payload.coverage === "object" &&
          !Array.isArray(payload.coverage)
            ? payload.coverage
            : {};
        const value = ExamExtractOutput.parse({
          ...coverage,
          questions: quiz.data.questions,
          watermark: quiz.data.watermark,
        });
        if (!value.rejected) {
          assertPastExamSource(value.questions, input.sanitizedText);
          return {
            ok: true,
            result: value,
            quizId: quiz.data.id,
            modelId: quiz.data.model_id,
            usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 },
            costUsd: 0,
            tokenBudget,
          };
        }
      } catch {
        /* A stale or incompatible draft is never used. */
      }
    }
  }
  let result: Awaited<ReturnType<typeof generate>>;
  try {
    const local = readNumberedPastExam(input.sanitizedText);
    result = local
      ? {
          text: JSON.stringify(local),
          modelId: "local/past-exam-v1",
          usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 },
          finishReason: "stop",
        }
      : await generate({
          tool: "exam-extract",
          responseSchema: ExamExtractOutput,
          rulePrompt,
          dynamicContext,
          // 본문 cap — 2~3쪽에 100문제 박힌 기출도 본문 전체를 봐야 끝번호까지 안 빠진다.
          // 80K → 160K로 (Haiku·Gemini Flash 컨텍스트 여유 안). 입력이 잘려 뒷문제를 못 보던 문제 차단.
          userInput: input.sanitizedText.slice(0, 160_000),
          // 100문제 × (stem+보기+정답+해설+sourceQuote) ≈ 300~350토큰 → 최대 ~35K 출력.
          // 6144는 50문제도 못 담아 뒤가 잘렸음 → 32000으로. (Haiku 4.5·Gemini Flash 모두 수용)
          maxTokens: 32_000,
          temperature: 0.1, // 추출은 결정적이어야. 창의성 최소
          // 자료 본문 캐시 — 재시도·1h 내 재실행 시 cache read. Anthropic(Haiku) 경로에서 큰 입력 절감.
          cacheUserInput: true,
        });
  } catch (e) {
    await logGeneration({
      ownerId: input.ownerId,
      materialId: input.materialId,
      modelId: getModelIdFor("exam-extract"),
      status: "error",
      errorMessage: e instanceof Error ? e.message : String(e),
    });
    return {
      ok: false,
      stage: "ai",
      error:
        e instanceof ProviderBillingError
          ? e.message
          : "기출문제를 읽지 못했어요. 잠시 후 다시 시도해주세요.",
    };
  }

  // Zod 검증
  let extracted: ExamExtractOutputT;
  try {
    if (result.finishReason === "length" || result.finishReason === "error")
      throw new Error("기출 추출 응답이 완성되지 않았어요. 자료를 나누어 다시 시도해주세요.");
    extracted = parseModelJson(ExamExtractOutput, result.text);
    if (!extracted.rejected) assertPastExamSource(extracted.questions, input.sanitizedText);
    if (
      !extracted.rejected &&
      input.sanitizedText.length > 160_000 &&
      !result.modelId.startsWith("local/")
    ) {
      extracted.truncated = true;
      extracted.processedCharacters = 160_000;
      extracted.totalCharacters = input.sanitizedText.length;
    }
  } catch (e) {
    await logGeneration({
      ownerId: input.ownerId,
      materialId: input.materialId,
      modelId: result.modelId,
      usage: result.usage,
      cost: estimateCost(result.usage, result.modelId),
      status: "error",
      errorMessage: `Zod 검증 실패: ${e instanceof Error ? e.message : String(e)}`,
      payload: { rawText: result.text.slice(0, 4000) },
    });
    return {
      ok: false,
      stage: "validation",
      error: "기출문제 형식이 맞지 않았어요. 다시 시도해주세요.",
    };
  }

  // 워터마크 정확성 검증 (CLAUDE.md §4 — 모델이 문구 변형/누락하면 검증 실패로 봄)
  if (!hasWatermark(extracted)) {
    await logGeneration({
      ownerId: input.ownerId,
      materialId: input.materialId,
      modelId: result.modelId,
      usage: result.usage,
      cost: estimateCost(result.usage, result.modelId),
      status: "error",
      errorMessage: "워터마크 누락 또는 변형",
      payload: { watermark: extracted.watermark },
    });
    return {
      ok: false,
      stage: "validation",
      error: "출력에 학습 보조 워터마크가 빠졌어요. 다시 시도해주세요.",
    };
  }

  // 거절된 경우 — quizzes 저장 X. 로그만 남기고 결과 반환.
  if ("rejected" in extracted && extracted.rejected === true) {
    await logGeneration({
      ownerId: input.ownerId,
      materialId: input.materialId,
      modelId: result.modelId,
      usage: result.usage,
      cost: estimateCost(result.usage, result.modelId),
      status: "rejected",
      errorMessage: extracted.reason,
      payload: { extracted },
    });
    return {
      ok: true,
      result: extracted,
      modelId: result.modelId,
      usage: result.usage,
      costUsd: estimateCost(result.usage, result.modelId),
      tokenBudget,
      quizId: null,
    };
  }

  // ✅ 추출 성공 — quizzes 테이블에 mode='extracted'로 저장
  // sourceQuote가 자료 full_text에 substring 매칭되는지 검증 (옵션·경고만 로그)
  const verifiedQuestions = verifyEvidence(extracted.questions, input.fullText);

  // Preserve source answers. Missing answers stay unconfirmed rather than guessed.
  const solvedQuestions = verifiedQuestions;
  const solvedCount = 0;
  const solveCostUsd = 0;
  if (input.jobExecution) {
    const current = await getJob({ ownerId: input.ownerId, jobId: input.jobExecution.id });
    if (current?.status !== "running" || current.retryCount !== input.jobExecution.retryCount)
      return { ok: false, stage: "db", error: "이전 실행의 추출 결과는 저장하지 않았어요." };
  }

  const admin = getAdminSupabase();
  const quizInsert = await admin
    .from("quizzes")
    .insert({
      ...(input.jobExecution ? { id: input.jobExecution.id } : {}),
      owner_id: input.ownerId,
      material_id: input.materialId,
      course_id: input.courseId ?? null,
      title: `${input.title} — 기출 추출`,
      // mode 컬럼은 마이그레이션 0013에서 추가됨. 'extracted'로 박아 생성된 문제와 구분.
      // 마이그레이션 안 돌리면 column 없어 23502 발생 → 사용자에게 안내 필요.
      mode: "extracted",
      question_count: solvedQuestions.length,
      questions: solvedQuestions as unknown as Json,
      watermark: extracted.watermark,
      model_id: result.modelId,
    })
    .select("id")
    .single();

  if (quizInsert.error?.code === "23505" && input.jobExecution) {
    const prior = await admin
      .from("quizzes")
      .select("id,questions")
      .eq("id", input.jobExecution.id)
      .eq("owner_id", input.ownerId)
      .eq("material_id", input.materialId)
      .eq("mode", "extracted")
      .single();
    if (prior.data)
      return {
        ok: true,
        result: {
          ...extracted,
          questions: prior.data.questions as unknown as ExamExtractedQuestionT[],
        },
        modelId: result.modelId,
        usage: result.usage,
        costUsd: estimateCost(result.usage, result.modelId),
        tokenBudget,
        quizId: prior.data.id,
      };
  }
  if (quizInsert.error || !quizInsert.data) {
    await logGeneration({
      ownerId: input.ownerId,
      materialId: input.materialId,
      modelId: result.modelId,
      usage: result.usage,
      cost: estimateCost(result.usage, result.modelId),
      status: "error",
      errorMessage: `quizzes insert 실패: ${quizInsert.error?.message ?? "unknown"}`,
      payload: { extracted },
    });
    logServerError("[exam-extract] quizzes insert failed", quizInsert.error?.message);
    return {
      ok: false,
      stage: "db",
      error: "추출 결과를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.",
    };
  }

  // 추출 비용 + 풀이 비용 합산. 풀이를 안 했으면(solveCostUsd=0) 추출 비용 그대로.
  const costUsd = estimateCost(result.usage, result.modelId) + solveCostUsd;
  await logGeneration({
    ownerId: input.ownerId,
    materialId: input.materialId,
    modelId: result.modelId,
    usage: result.usage,
    cost: estimateCost(result.usage, result.modelId),
    status: "ok",
    payload: {
      sourceHash,
      questionCount: solvedQuestions.length,
      aiSolvedCount: solvedCount,
      coverage: {
        totalQuestions: extracted.totalQuestions,
        truncated: extracted.truncated,
        processedCharacters: extracted.processedCharacters,
        totalCharacters: extracted.totalCharacters,
      },
      quizId: quizInsert.data.id,
    },
  });

  // 반환 result에도 풀이로 채워진 questions를 반영 — DB와 일관.
  const resultWithSolved: ExamExtractOutputT = { ...extracted, questions: solvedQuestions };

  return {
    ok: true,
    result: resultWithSolved,
    modelId: result.modelId,
    usage: result.usage,
    costUsd,
    tokenBudget,
    quizId: quizInsert.data.id,
  };
}

/**
 * sourceQuote가 본문에 실제로 substring 매칭되는지 검증.
 * 매칭 안 되는 문제는 needsManualCheck=true로 표시 (AI가 본문에 없는 걸 가져왔을 가능성).
 */
function verifyEvidence(
  questions: ExamExtractedQuestionT[],
  fullText: string,
): ExamExtractedQuestionT[] {
  // full_text에서 공백·줄바꿈 정규화
  const haystack = fullText.replace(/\s+/g, " ");
  return questions.map((q) => {
    const needle = q.sourceQuote.replace(/\s+/g, " ").slice(0, 100); // 앞 100자만 검증
    const found = haystack.includes(needle);
    if (!found) {
      return { ...q, needsManualCheck: true };
    }
    return q;
  });
}

function buildDynamicContext(meta: {
  title: string;
  pageCount?: number;
  textLength: number;
}): string {
  const lines: string[] = ["자료 메타:", `- 제목: ${meta.title}`, `- 종류: exam (기출문제)`];
  if (meta.pageCount) lines.push(`- 분량: ${meta.pageCount}쪽`);
  lines.push(`- 본문 길이: ${meta.textLength}자`);
  lines.push(
    "",
    "이 자료는 학생이 type=exam으로 분류한 기출문제 PDF입니다.",
    "본문에서 문제·정답·해설을 그대로 추출하세요. 새로 만들지 마세요.",
  );

  // 과목 영역 — 자료 제목 기준 (exam은 classification을 안 돌림. 비용 절약)
  const subject = detectSubject({ materialTitle: meta.title });
  if (subject !== "default") {
    const section = buildPlaybookSection(subject, "examExtract");
    if (section) {
      lines.push("", `(영역: ${SUBJECT_LABEL[subject]})`, section);
    }
  }

  return lines.join("\n");
}

async function logGeneration(opts: {
  ownerId: string;
  materialId: string;
  modelId: string;
  usage?: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheCreationTokens: number;
  };
  cost?: number;
  status: "ok" | "rejected" | "error";
  errorMessage?: string;
  payload?: Record<string, unknown>;
}): Promise<void> {
  await logGenerationUsage({
    owner_id: opts.ownerId,
    material_id: opts.materialId,
    tool: "exam-extract",
    model_id: opts.modelId,
    model_provider: opts.modelId.startsWith("local/") ? null : getModelVendor(opts.modelId),
    input_tokens: opts.usage?.inputTokens ?? 0,
    output_tokens: opts.usage?.outputTokens ?? 0,
    cache_read_tokens: opts.usage?.cacheReadTokens ?? 0,
    cache_creation_tokens: opts.usage?.cacheCreationTokens ?? 0,
    cost_usd: opts.cost ?? 0,
    status: opts.status,
    error_message: opts.errorMessage ?? null,
    payload: opts.payload ?? {},
  });
}
