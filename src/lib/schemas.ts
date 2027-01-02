import { z } from "zod";
import { QUIZ_VISUAL_TYPES } from "@/lib/quiz-passage";
import { SUMMARY_SCOPES } from "@/lib/summary-scope";
import { PaperItem } from "./exam-paper/schema";
import { WATERMARK } from "./watermark";

export { WATERMARK } from "./watermark";

/**
 * 요약 블록 — 모든 type에서 sourcePage·sourceQuote 선택 가능.
 * 학생이 "이거 자료 몇 쪽에서 나왔지?" 확인할 수 있어야 신뢰됨 (skills-v2 §스킬 3).
 */
const SummaryBlockBase = {
  /** 자료 본문 페이지 번호 — 추출 가능하면 박기 */
  sourcePage: z.number().int().min(1).max(2000).nullable().optional(),
  /** 자료 본문 substring 인용 (검증은 서비스 레이어가 권장) */
  sourceQuote: z.string().max(400).nullable().optional(),
};

export const SummarizeOutput = z.object({
  leadSentence: z.string().min(10).max(200),
  blocks: z
    .array(
      z.discriminatedUnion("type", [
        z.object({
          type: z.literal("h2"),
          content: z.string().min(2).max(80),
          ...SummaryBlockBase,
        }),
        z.object({
          type: z.literal("para"),
          content: z.string().min(20).max(800),
          ...SummaryBlockBase,
        }),
        z.object({
          type: z.literal("bullets"),
          items: z.array(z.string().min(2).max(300)).min(1).max(20),
          ...SummaryBlockBase,
        }),
        z.object({
          type: z.literal("table"),
          caption: z.string().min(2).max(120),
          headers: z.array(z.string().min(1).max(80)).min(2).max(6),
          rows: z
            .array(z.array(z.string().max(400)).min(2).max(6))
            .min(1)
            .max(30),
          ...SummaryBlockBase,
        }),
        z.object({
          type: z.literal("flow"),
          caption: z.string().min(2).max(120),
          steps: z
            .array(
              z.object({
                label: z.string().min(1).max(60),
                detail: z.string().max(240),
              }),
            )
            .min(2)
            .max(8),
          ...SummaryBlockBase,
        }),
        z.object({
          type: z.literal("callout"),
          tone: z.enum(["info", "warn", "tip"]),
          content: z.string().min(10).max(600),
          ...SummaryBlockBase,
        }),
      ]),
    )
    // 최소 5 — 너무 짧은 요약이 안 나오게. 자료 짧으면 reviewSpots로 보충.
    // max 500 — 2026-05-31 사용자 결정: Gemini Flash로 모델 바꾸며 cap 5배 (100→500).
    // 합본·100p 자료에서도 잘릴 일 없게.
    .min(5)
    .max(2000),
  // max 500 — blocks와 같은 정책. 어학 자료처럼 단어가 많아도 다 담음.
  keywords: z.array(z.string().min(1).max(60)).min(3).max(500),
  reviewSpots: z
    .array(
      z.object({
        title: z.string().min(2).max(80),
        why: z.string().min(10).max(400),
      }),
    )
    .min(1)
    .max(8),
  watermark: z.string().min(10),
  requestedScope: z.enum(SUMMARY_SCOPES).optional(),
  // Written by the service, never trusted from model output. Optional for old cached summaries.
  coverage: z
    .object({
      processedChunks: z.number().int().positive(),
      totalChunks: z.number().int().positive(),
      inputCharacters: z.number().int().nonnegative(),
      sourcePages: z.array(z.number().int().positive()),
      citedPages: z.array(z.number().int().positive()),
      pageCount: z.number().int().nonnegative().nullable(),
      warnings: z.array(z.string()),
    })
    .optional(),
});
export const SummarizeGenerationSchema = SummarizeOutput.omit({
  coverage: true,
  requestedScope: true,
});
export type SummarizeOutputT = z.infer<typeof SummarizeOutput>;

/**
 * 퀴즈 한 문제.
 *
 * kind는 옵션 — 미지정·미저장은 "multiple-choice"로 해석 (기존 데이터 호환).
 * 출제 시 generate-form에서 multi-select로 골라온 종류 중 하나가 박힘.
 *
 * 종류별 필드 사용:
 *   - multiple-choice: choices 4개 + answer ("A"~"D")
 *   - short-answer:    choices null + answer (정답 텍스트)
 *   - essay:           choices null + answer (모범답안 핵심 키워드/방향)
 *
 * 풀이 UI와 채점은 객관식·단답형·서술형을 모두 지원한다.
 */
const QuizKind = z.preprocess(
  (value) => {
    if (typeof value !== "string") return value;
    const normalized = value.trim().toLowerCase().replaceAll("_", "-");
    if (["mcq", "multiplechoice", "multiple-choice", "객관식"].includes(normalized)) {
      return "multiple-choice";
    }
    if (["short", "shortanswer", "short-answer", "단답형"].includes(normalized)) {
      return "short-answer";
    }
    if (["essay", "서술형", "논술형"].includes(normalized)) return "essay";
    return value;
  },
  z.enum(["multiple-choice", "short-answer", "essay"]).default("multiple-choice"),
);

const QuizDifficulty = z.preprocess(
  // 최종 난이도는 서비스가 사용자의 선택값으로 덮어쓴다. 모델이 medium·中級처럼
  // 다른 라벨을 써도 전체 JSON을 버리지 않도록 임시 기본값으로만 정규화한다.
  (value) => (value === "쉬움" || value === "보통" || value === "어려움" ? value : "보통"),
  z.enum(["쉬움", "보통", "어려움"]),
);

export const ExamQuestionMeta = z.object({
  arithmeticChecks: z
    .array(z.object({ expression: z.string(), result: z.string() }))
    .max(4)
    .optional(),
  examId: z.string().uuid().nullable().optional(),
  examName: z.string().optional(),
  topic: z.string().optional(),
  cognitiveLevel: z.enum(["recall", "understand", "apply", "analyze"]).optional(),
  rubric: z
    .array(z.object({ id: z.string().uuid(), label: z.string(), points: z.number().positive() }))
    .max(6)
    .optional(),
  rubricOrigin: z.enum(["teacher", "practice"]).optional(),
  number: z.number().int().positive(),
  points: z.number().positive(),
  label: z.string(),
  answerFormat: z.string(),
  sources: z.array(
    z.object({
      id: z.string().uuid(),
      title: z.string(),
      page: z.number().int().positive().nullable(),
      quote: z.string(),
    }),
  ),
  focus: z.array(z.string()).min(1).max(4),
  checks: z.array(z.string()).min(1).max(4),
});
export const ExamPracticeReport = z.object({
  totalPoints: z.number(),
  generatedPoints: z.number(),
  missing: z.array(
    z.object({
      number: z.number(),
      label: z.string(),
      points: z.number(),
      sourceRequirement: z.string(),
      reason: z.string().optional(),
    }),
  ),
});

export const QuizQuestion = z
  .object({
    exam: ExamQuestionMeta.optional(),
    /** Exam-paper layout and answer format (src/lib/exam-paper). Absent on classic quizzes. */
    paper: PaperItem.optional(),
    id: z.number().int().positive(),
    kind: QuizKind,
    difficulty: QuizDifficulty,
    topic: z.preprocess(
      (value) => (typeof value === "string" && value.trim() ? value : "핵심 개념"),
      z.string().min(1).max(60),
    ),
    stem: z.string().min(15).max(400),
    passage: z.string().min(10).max(5000).nullable().optional(),
    visual: z.enum(QUIZ_VISUAL_TYPES).nullable().optional(),
    // 객관식이 아니면 null. zod default가 풀어주므로 호출자는 null 또는 undefined 둘 다 OK.
    choices: z.preprocess(
      // Gemini가 비객관식에서 `null` 대신 `[]`를 자주 반환한다. 의미는 같으므로
      // null로 정규화하되, 1~3개처럼 정말 깨진 객관식 배열은 계속 거부한다.
      (value) => (Array.isArray(value) && value.length === 0 ? null : value),
      z
        .array(
          z.object({
            key: z.enum(["A", "B", "C", "D"]),
            text: z.string().min(1).max(300),
          }),
        )
        .length(4)
        .nullable()
        .optional(),
    ),
    // 객관식이면 "A"~"D" 한 글자. 단답/서술이면 자유 텍스트.
    answer: z.string().min(1).max(2000),
    explanation: z.string().min(20).max(500),
    evidence: z.string().min(0).max(2000),
    evidencePage: z.number().int().nullable().optional(),
    trapAnalysis: z.string().nullable().optional(),
    hint: z.string().min(5).max(200).nullable().optional(),
  })
  .superRefine((question, ctx) => {
    const paper = question.paper;
    if (!paper) return;
    // A paper blank is answered with the paper control, never with A-D choices.
    const expectedKind = paper.format === "text" ? ["short-answer", "essay"] : ["short-answer"];
    if (!expectedKind.includes(question.kind))
      ctx.addIssue({ code: "custom", message: `paper ${paper.format} needs kind short-answer` });
    if (question.choices)
      ctx.addIssue({ code: "custom", message: "paper items carry options, not choices" });
    // Paper blanks carry their own points and grading; course-exam metadata (rubrics,
    // worked arithmetic) belongs to the classic exam flow.
    if (question.exam) ctx.addIssue({ code: "custom", message: "paper items carry no exam meta" });
  });
export type QuizQuestionT = z.infer<typeof QuizQuestion>;

export const QuizOutput = z.union([
  z.object({
    questions: z.array(QuizQuestion).min(1).max(50),
    rejected: z.literal(false).optional(),
    watermark: z.string().min(10),
  }),
  z.object({
    questions: z.array(QuizQuestion).length(0),
    rejected: z.literal(true),
    reason: z.string().min(10),
    watermark: z.string().min(10),
  }),
]);
export type QuizOutputT = z.infer<typeof QuizOutput>;

const QuizModelEnvelope = z.object({
  questions: z.array(z.unknown()).max(50),
  rejected: z.boolean().optional(),
  reason: z.string().nullable().optional(),
  watermark: z.string().min(10),
});

export interface ParsedQuizModelJson {
  output: QuizOutputT;
  invalidQuestions: Array<{ index: number; reason: string }>;
}

/** 한 문제의 형식 오류가 같은 응답의 정상 문제까지 전부 버리지 않도록 문제 단위로 파싱한다. */
export function parseQuizModelJson(raw: string): ParsedQuizModelJson {
  const envelope = parseModelJson(QuizModelEnvelope, raw);
  if (envelope.rejected) {
    return {
      output: QuizOutput.parse({
        questions: envelope.questions,
        rejected: true,
        reason: envelope.reason,
        watermark: envelope.watermark,
      }),
      invalidQuestions: [],
    };
  }

  const questions: QuizQuestionT[] = [];
  const invalidQuestions: ParsedQuizModelJson["invalidQuestions"] = [];
  for (const [index, value] of envelope.questions.entries()) {
    const parsed = QuizQuestion.safeParse(value);
    if (parsed.success) questions.push(parsed.data);
    else {
      invalidQuestions.push({
        index,
        reason: parsed.error.issues
          .slice(0, 3)
          .map((issue) => `${issue.path.join(".") || "question"}: ${issue.message}`)
          .join(" | "),
      });
    }
  }

  if (questions.length === 0) {
    throw new Error(
      invalidQuestions.length > 0
        ? `모든 문제가 형식 검증에 실패했어요: ${invalidQuestions[0].reason}`
        : "모델이 문제를 하나도 만들지 않았어요.",
    );
  }

  return {
    output: QuizOutput.parse({
      questions,
      rejected: false,
      watermark: envelope.watermark,
    }),
    invalidQuestions,
  };
}

/**
 * 기출문제 추출 — PDF 본문에 이미 존재하는 문제·정답·해설을 그대로 가져온다.
 *
 * 핵심 가드 (CLAUDE.md §4 치팅 라인):
 *   - 새 문제 생성 X. 본문에 적힌 그대로만.
 *   - 정답이 본문에 없거나 불분명하면 answer=null + needsManualCheck=true.
 *   - 추측 X. 모범답안 만들기 X.
 *   - 풀이 모드에서 사용자가 답을 입력하기 전까지 answer/explanation 노출 금지 (UI 게이트).
 *
 * 스키마는 객관식·단답형·서술형 3종을 한 배열에 섞어 담음.
 *  - kind=multiple-choice: choices 4개 필수, answer는 키("A"~"D") 또는 null
 *  - kind=short-answer: choices 없음, answer는 정답 단어/구
 *  - kind=essay: choices 없음, answer는 모범답안의 핵심 키워드/방향
 */
export const ExamExtractedQuestion = z.object({
  id: z.number().int().positive(),
  sourceNumber: z.string().max(80).optional(),
  kind: z.enum(["multiple-choice", "short-answer", "essay"]),
  stem: z.string().min(5).max(2000),
  choices: z
    .array(
      z.object({
        key: z.enum(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"]),
        text: z.string().min(1).max(500),
        sourceLabel: z.string().max(12).optional(),
      }),
    )
    .min(2)
    .max(10)
    .nullable()
    .optional(),
  /** 정답. multiple-choice면 "A"~"D" 한 글자. short-answer/essay면 정답 텍스트. null이면 본문에 정답 없음. */
  answer: z.string().min(1).max(2000).nullable(),
  /** 본문에 있는 해설. 없으면 null. AI가 새로 작성 금지. */
  explanation: z.string().min(5).max(2000).nullable(),
  /** PDF 페이지 번호 (vision 추출 시 박을 수 있으면). */
  sourcePageNum: z.number().int().min(1).max(2000).nullable(),
  /** 본문 substring 인용 — full_text 검증용. */
  sourceQuote: z.string().min(2).max(1000),
  /**
   * 정답이 불명확하거나 형식 변형이 필요한 경우 true.
   * 학생에게 "AI가 자신 없음, 본인이 확인" 시그널.
   */
  needsManualCheck: z.boolean().default(false),
  /**
   * 정답의 출처.
   *   - "material": PDF 본문에 정답이 명시돼 있어 그대로 추출 (신뢰도 높음).
   *   - "ai": 본문에 정답이 없어 exam-solve가 풀어낸 추정 정답 (UI에 "AI 추정" 경고 + §4 가드).
   * 추출기는 이 필드를 안 줄 수 있어 default "material" (기존 데이터·종전 동작 호환).
   */
  answerSource: z.enum(["material", "ai"]).default("material"),
});
export type ExamExtractedQuestionT = z.infer<typeof ExamExtractedQuestion>;

export const ExamExtractOutput = z.union([
  z.object({
    questions: z.array(ExamExtractedQuestion).min(1).max(100),
    rejected: z.literal(false).optional(),
    /** 추출 메타 — 자료에서 발견된 총 문제 수가 100개 초과면 truncated 표시 */
    truncated: z.boolean().default(false),
    totalQuestions: z.number().int().nonnegative().optional(),
    processedCharacters: z.number().int().nonnegative().optional(),
    totalCharacters: z.number().int().nonnegative().optional(),
    watermark: z.string().min(10),
  }),
  z.object({
    questions: z.array(ExamExtractedQuestion).length(0),
    rejected: z.literal(true),
    reason: z.string().min(10),
    watermark: z.string().min(10),
  }),
]);
export type ExamExtractOutputT = z.infer<typeof ExamExtractOutput>;

/**
 * 기출 풀이 (exam-solve) — 추출 단계에서 본문에 정답이 없던 문제(answer=null)를
 * 추론 강한 모델로 직접 풀어 "AI 추정" 정답을 만든다.
 *
 * 핵심 가드 (CLAUDE.md §4):
 *   - 이 출력의 answer는 본문 근거가 아니라 모델 추론 결과 → 반드시 answerSource="ai"로 박힌다.
 *   - explanation에 "왜 이 답인지" 근거를 적되, 본문에 없는 사실 주장 금지 (모델 일반 지식 + 문제 자체).
 *   - confidence로 모델 자신감을 0~1로 표기 — UI에서 낮으면 더 강한 경고.
 *
 * 입력은 stem·choices를 이미 가진 문제이므로 모델은 풀이 결과만 id로 매핑해 돌려준다.
 */
export const ExamSolvedAnswer = z.object({
  /** 어느 문제인지 — ExamExtractedQuestion.id와 매칭. */
  id: z.number().int().positive(),
  /** 추정 정답. multiple-choice면 "A"~"D", 그 외엔 정답 텍스트. 도저히 못 풀면 null. */
  answer: z.string().min(1).max(2000).nullable(),
  /** 왜 이 답인지 근거 (한국어). 본문에 없는 사실 날조 금지. 못 풀면 null. */
  explanation: z.string().min(5).max(2000).nullable(),
  /** 모델 자신감 0~1. 낮을수록 UI에서 강한 "확인 필요" 경고. */
  confidence: z.number().min(0).max(1).default(0.5),
});
export type ExamSolvedAnswerT = z.infer<typeof ExamSolvedAnswer>;

export const ExamSolveOutput = z.object({
  answers: z.array(ExamSolvedAnswer).min(0).max(100),
  watermark: z.string().min(10),
});
export type ExamSolveOutputT = z.infer<typeof ExamSolveOutput>;

export const SyllabusEvent = z.object({
  kind: z.enum(["exam", "assignment", "presentation", "class", "etc"]),
  title: z.string().min(1).max(120),
  notes: z.string().max(500).nullable().optional(),
  // ISO 8601 (예: "2026-06-15" 또는 "2026-06-15T13:00:00+09:00")
  startsAt: z.string().min(8).max(40),
  endsAt: z.string().min(8).max(40).nullable().optional(),
  allDay: z.boolean().default(true),
  weightPercent: z.number().min(0).max(100).nullable().optional(),
  // 강의계획서에서 명시도 — 0~1
  confidence: z.number().min(0).max(1).default(0.7),
});
export type SyllabusEventT = z.infer<typeof SyllabusEvent>;

export const SyllabusOutput = z.object({
  course: z.object({
    name: z.string().min(1).max(80),
    professor: z.string().max(40).nullable().optional(),
    location: z.string().max(80).nullable().optional(),
    schedule: z.array(z.string().min(2).max(60)).max(7).optional(),
    termStart: z.string().min(8).max(40).nullable().optional(),
    termEnd: z.string().min(8).max(40).nullable().optional(),
  }),
  events: z.array(SyllabusEvent).min(0).max(60),
  watermark: z.string().min(10),
});
export type SyllabusOutputT = z.infer<typeof SyllabusOutput>;

/**
 * 시간표 — 한 학기 듣는 모든 강의를 한 표에 모아둔 PDF·이미지.
 * syllabus와 다름 — 시험·과제 절대 날짜는 거의 없음, 대신 요일·교시·강의실·교수가 핵심.
 */
export const TimetableSlot = z.object({
  // "MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"
  weekday: z.enum(["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]),
  // 24시간 "HH:MM"
  // 모델이 "9:00"처럼 앞 0을 빼도 후처리에서 안전하게 "09:00"으로 정규화한다.
  // 모델은 시간이 없는 비동기 강의를 null로 돌려주기도 한다. 한 슬롯의 null 때문에
  // 정상 강의까지 포함한 응답 전체를 버리지 않고, 빈 문자열로 받아 후처리에서 해당
  // 슬롯만 제외한다. 사용자 확정 API는 별도 엄격 스키마(HH:MM)를 계속 사용한다.
  startTime: z.preprocess((value) => (value == null ? "" : value), z.string().max(5)),
  endTime: z.preprocess((value) => (value == null ? "" : value), z.string().max(5)),
  location: z.string().max(120).nullable().optional(),
  startPeriod: z.number().int().min(0).max(30).nullish(),
  endPeriod: z.number().int().min(0).max(30).nullish(),
});
export type TimetableSlotT = z.infer<typeof TimetableSlot>;

export const TimetableCourse = z.object({
  name: z.string().min(1).max(80),
  professor: z.string().max(40).nullable().optional(),
  location: z.string().max(120).nullable().optional(),
  slots: z.array(TimetableSlot).min(0).max(14),
  credits: z.number().min(0).max(10).nullable().optional(),
  // 시간표 추출 신뢰도 — 0~1. 격자 인식·시간 정규화·과목명 매칭이 얼마나
  // 확실했는지의 종합 점수. 모델이 안 채우면 0.7 (보통). UI HITL 단계에서
  // 0.7 미만이면 빨간 배지로 사용자 검수를 강제. (NEXT-STEPS.md §3)
  confidence: z.number().min(0).max(1).default(0.7),
});
export type TimetableCourseT = z.infer<typeof TimetableCourse>;

export const TimetableReviewWarning = z.object({
  code: z.enum([
    "invalid-time",
    "deduplicated",
    "merged-slots",
    "missing-time",
    "conflict",
    "school-period-times",
  ]),
  message: z.string().min(1).max(240),
  courseNames: z.array(z.string().min(1).max(80)).max(6).default([]),
});
export type TimetableReviewWarningT = z.infer<typeof TimetableReviewWarning>;

export const TimetableOutput = z.object({
  termYear: z.number().int().min(2020).max(2099).nullable().optional(),
  termLabel: z.string().max(40).nullable().optional(), // "2026 1학기" 등
  courses: z.array(TimetableCourse).min(0).max(40),
  rejected: z.boolean().default(false),
  rejectionReason: z.string().max(240).nullable().default(null),
  // 모델 값은 서비스 후처리에서 덮어쓴다. 기본값은 이전 출력과의 호환용.
  warnings: z.array(TimetableReviewWarning).max(30).default([]),
  watermark: z.string().min(10),
  // What the grid's left axis and header say, copied verbatim by the model.
  // The server decides clock vs period from these labels (timetable-axis.ts).
  timeAxis: z
    .object({
      kind: z.enum(["clock", "period", "none"]).catch("none"),
      labels: z.array(z.string().max(20)).max(30).catch([]),
      dayHeaders: z.array(z.string().max(12)).max(7).catch([]),
    })
    .nullish()
    .catch(null),
});
export type TimetableOutputT = z.infer<typeof TimetableOutput>;

export const WizardSourceReference = z.object({
  sourceId: z.string().min(1).max(40),
  quote: z.string().min(10).max(360),
  materialId: z.string().optional(),
  title: z.string().optional(),
  page: z.number().int().positive().nullable().optional(),
});
export type WizardSourceReferenceT = z.infer<typeof WizardSourceReference>;

export const AssignmentTable = z.object({
  caption: z.string().trim().min(2).max(65),
  headers: z.array(z.string().trim().min(1).max(25)).min(2).max(4),
  rows: z
    .array(z.array(z.string().trim().min(1).max(30)).min(2).max(4))
    .min(2)
    .max(5),
  sourceIds: z.array(z.string().min(1).max(40)).min(1).max(6),
});
export type AssignmentTableT = z.infer<typeof AssignmentTable>;

export const AssignmentTableResponse = z
  .object({
    caption: z.string(),
    headers: z.array(z.string()),
    rows: z.array(z.array(z.string())),
    sourceIds: z.array(z.string()),
  })
  .nullable();

const WizardDraftFields = {
  table: AssignmentTable.nullable().optional(),
  references: z.array(WizardSourceReference).max(6).optional(),
  draft: z.string().trim().max(2400).optional(),
};
const WizardQualityFields = {
  rubricChecks: z
    .array(
      z.object({
        requirement: z.string().min(1).max(240),
        action: z.string().min(1).max(320),
      }),
    )
    .max(10)
    .optional(),
  evidenceNotes: z.array(z.string().min(1).max(240)).max(8).optional(),
};

export const PresentationOutput = z.object({
  ...WizardQualityFields,
  outline: z
    .array(
      z.object({
        ...WizardDraftFields,
        slideNo: z.number().int().positive(),
        title: z.string().min(2).max(40),
        purpose: z.string().min(5).max(80),
        structure: z.array(z.string().min(5).max(160)).min(3).max(5),
        speakerNote: z.string().min(20).max(120),
        estimatedSec: z.number().int().min(10).max(600),
      }),
    )
    .min(4)
    .max(12),
  qaBank: z
    .array(
      z.object({
        references: WizardDraftFields.references,
        question: z.string().min(10).max(200),
        intent: z.string().trim().min(2).max(80),
        answerHint: z.string().min(20).max(300),
      }),
    )
    .length(5),
  deliveryTips: z.array(z.string().min(10).max(160)).min(2).max(8),
  watermark: z.string().min(10),
});
export type PresentationOutputT = z.infer<typeof PresentationOutput>;

/**
 * 시험 벼락치기 — 남은 시간을 단원·시간 블록으로 쪼개주는 위저드.
 *
 * 사활: 잘못된 단원 추천 → 시험 망 → 환불 요구. 신뢰도 즉시 붕괴.
 * 따라서 topic 추천은 반드시 사용자가 업로드한 자료에 근거해야 한다.
 */
export const ExamCramTopic = z.object({
  /** 단원 이름 — 자료의 h2·섹션 그대로 인용 */
  name: z.string().min(2).max(80),
  /** 이 단원이 시험에 차지할 비중 추정 0~1 — 자료 분량·강조 표시 기준 */
  weight: z.number().min(0).max(1),
  /** 자료 ID 배열 — 어느 자료에서 나온 단원인지 추적 */
  basedOnMaterialIds: z.array(z.string().min(1)).min(1).max(10),
  /** 자료 본문에서 substring 인용 — 왜 이 단원을 골랐는지 근거 */
  evidence: z.string().min(10).max(500),
  /** 학생이 약점이라 표기했거나 출제 빈도 높은 곳이면 표시 */
  priority: z.enum(["high", "mid", "low"]),
  /** 이 단원에서 꼭 봐야 할 개념 3~6개 */
  mustReview: z.array(z.string().min(2).max(80)).min(3).max(6),
  /** 자주 헷갈리는 짝 (예: "Peterson vs Dekker") — 있으면 추가 */
  commonMistakes: z.array(z.string().min(5).max(160)).max(4).optional(),
});
export type ExamCramTopicT = z.infer<typeof ExamCramTopic>;

export const ExamCramTimeBlock = z.object({
  /** 블록 순서 (시작 시점부터 1) */
  order: z.number().int().positive(),
  /** 이 블록에 쓸 시간 분 */
  durationMin: z.number().int().min(5).max(180),
  /** 다룰 단원 이름 (topics[].name 중 하나) */
  topicName: z.string().min(2).max(80),
  /** 이 블록의 학습 모드 */
  mode: z.enum(["read", "summarize", "quiz", "review-mistakes", "rest"]),
  /** 이 블록 끝낸 후 학생이 스스로 답할 자기 점검 질문 1줄 */
  checkpoint: z.string().min(10).max(160),
});
export type ExamCramTimeBlockT = z.infer<typeof ExamCramTimeBlock>;

export const ExamCramOutput = z.union([
  z.object({
    /** 전체 학습 계획 한 줄 — "3시간 안에 1·3·5장 우선 + 풀이 2회독" 같이 */
    headline: z.string().min(10).max(200),
    /** 단원 우선순위 — 비중 높은 순 */
    topics: z.array(ExamCramTopic).min(1).max(8),
    /** 시간 블록 — 합계가 input.remainingMin과 ±10% 일치 */
    schedule: z.array(ExamCramTimeBlock).min(2).max(20),
    /** 시험 직전·시험 중 행동 팁 (수면·실수 줄이기 등) */
    finalTips: z.array(z.string().min(10).max(160)).min(2).max(6),
    rejected: z.literal(false).optional(),
    watermark: z.string().min(10),
  }),
  z.object({
    rejected: z.literal(true),
    reason: z.string().min(10).max(400),
    watermark: z.string().min(10),
  }),
]);
export type ExamCramOutputT = z.infer<typeof ExamCramOutput>;

/**
 * 과제 요구사항 체크리스트 — 교수 공지를 분석해 "감점 슈팅 체크리스트"를 만든다.
 *
 * 사활: 우리는 리포트 본문을 대신 써주지 않는다 (CLAUDE.md §4).
 * 그래서 출력은 "확인할 항목" + "본인이 답할 질문"만 — 본문 초안 X.
 *
 * 검증:
 *  - requirements[].quote는 노출된 공지 텍스트의 substring (사후 검증)
 *  - selfQuestions가 학생이 직접 답해야 할 형태 ("내 답:" 포함 권장)
 */
export const ChecklistRequirement = z.object({
  /** 공지에서 뽑은 요구사항 한 줄 — 학생 언어로 정리 */
  title: z.string().min(2).max(120),
  /** 어떤 카테고리인가 — UI 그루핑·우선순위 */
  category: z.enum(["분량", "형식", "내용", "참고문헌", "마감", "제출방식", "평가기준", "기타"]),
  /** 채점 영향 — high면 "감점 직결" 톤으로 */
  weight: z.enum(["high", "mid", "low"]),
  /** 공지에서의 substring 인용 (사후 검증으로 일치 확인) */
  quote: z.string().min(2).max(400),
  /** 왜 중요한가 한 줄 + 어떻게 확인할지 */
  why: z.string().min(10).max(300),
});
export type ChecklistRequirementT = z.infer<typeof ChecklistRequirement>;

export const ChecklistOutput = z.union([
  z.object({
    /** 과제 한 줄 요약 — "OO 분석 리포트, 4쪽, 5/20 마감" */
    headline: z.string().min(10).max(200),
    /** 가장 먼저 챙겨야 할 3개 — high weight 우선 */
    topRisks: z.array(z.string().min(5).max(160)).min(1).max(5),
    /** 요구사항 전체 — high·mid 섞임. UI에서 weight로 그룹 */
    requirements: z.array(ChecklistRequirement).min(1).max(20),
    /** 학생이 글 쓰기 전에 스스로 답해야 할 질문들 — 본문 초안 X, 질문만. */
    selfQuestions: z.array(z.string().min(10).max(200)).min(1).max(8),
    /** 명시 안 된 항목·교수에게 물어봐야 할 항목 (있으면) */
    openQuestions: z.array(z.string().min(10).max(200)).max(5).optional(),
    rejected: z.literal(false).optional(),
    watermark: z.string().min(10),
  }),
  z.object({
    rejected: z.literal(true),
    reason: z.string().min(10).max(400),
    watermark: z.string().min(10),
  }),
]);
export type ChecklistOutputT = z.infer<typeof ChecklistOutput>;

/**
 * 리포트 구조 설계 — 학생이 리포트 본문 쓰기 전에 목차·섹션별 가이드를 잡는다.
 *
 * 본인 메모와 검증된 인용이 있는 섹션은 수정 가능한 초안을 포함한다.
 *
 * 검증:
 *  - sections[].keyQuestions가 "본인이 답할 질문" 형태 (서술 문장 X)
 *  - sections[].purpose가 모두 다름 (중복 X)
 *  - 총 분량 합이 사용자 입력 targetPages와 ±25% 일치
 */
export const ReportSection = z.object({
  ...WizardDraftFields,
  /** 섹션 번호 — 1부터 N까지 연속 */
  order: z.number().int().positive(),
  /** 섹션 제목 — "서론", "분석 1: ..." 같이 */
  title: z.string().min(2).max(80),
  /** 이 섹션의 목적 한 문장 — "독자가 무엇을 얻는지" */
  purpose: z.string().min(10).max(160),
  /** 학생이 글 쓰기 전 스스로 답할 핵심 질문 3~5개. 답은 학생이 쓴다. */
  keyQuestions: z.array(z.string().min(10).max(200)).min(2).max(5),
  /** 권장 분량 (단어 수 또는 쪽 비중) — 1.0이 한 페이지 기준 */
  estimatedPages: z.number().min(0.1).max(10),
  /** 자료 인용이 필요하면 어디서 — substring 매칭 검증 */
  citationHint: z.string().min(0).max(300).optional(),
});
export type ReportSectionT = z.infer<typeof ReportSection>;

export const ReportStructureOutput = z.union([
  z.object({
    ...WizardQualityFields,
    /** 한 줄 요약 — "OO 주제 4쪽 분석 리포트, 4개 섹션" */
    headline: z.string().min(10).max(200),
    /** 리포트 전체 톤·접근 — "이 글은 ~ 흐름으로 진행" */
    thesis: z.string().min(20).max(400),
    /** 섹션 4~7개. 권장 페이지 합이 targetPages ±25% */
    sections: z.array(ReportSection).min(3).max(8),
    /** 본문 쓰기 전 학생이 스스로 체크할 항목 */
    preWriteChecks: z.array(z.string().min(10).max(200)).min(3).max(6),
    /** 자주 빠지는 함정 — "이건 빼먹기 쉬워요" */
    commonPitfalls: z.array(z.string().min(10).max(200)).min(2).max(5),
    rejected: z.literal(false).optional(),
    watermark: z.string().min(10),
  }),
  z.object({
    rejected: z.literal(true),
    reason: z.string().min(10).max(400),
    watermark: z.string().min(10),
  }),
]);
export type ReportStructureOutputT = z.infer<typeof ReportStructureOutput>;

export const BANNED_WORDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/효과적인/g, "좋은"],
  [/체계적인/g, "차근차근"],
  [/다양한/g, "여러"],
  [/중요합니다/g, "핵심이에요"],
  [/도움이 됩니다/g, "도와줘요"],
  [/활용하세요/g, "써보세요"],
  [/살펴보겠습니다/g, "한 번 볼게요"],
  [/알아보겠습니다/g, "짚어볼게요"],
  [/생각해드리겠습니다/g, ""],
  [/핵심적인/g, "가장 중요한"],
  [/본질적인/g, "근본"],
  [/전반적인/g, "전체적으로"],
  [/포괄적인/g, "두루두루"],
  [/이를 통해/g, "그래서"],
  [/결론적으로/g, "정리하면"],
  [/최적화된/g, "잘 맞춘"],
  [/진행해보겠습니다/g, "시작할게요"],
];

export interface BannedWordHit {
  word: string;
  count: number;
}

export function findBannedWords(text: string): BannedWordHit[] {
  const hits: BannedWordHit[] = [];
  for (const [pattern] of BANNED_WORDS) {
    const matches = text.match(pattern);
    if (matches && matches.length > 0) {
      hits.push({ word: matches[0], count: matches.length });
    }
  }
  return hits;
}

export function replaceBannedWords(text: string): string {
  let out = text;
  for (const [pattern, replacement] of BANNED_WORDS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

/**
 * 독후감 본문 — 8개 본문 도구 중 첫번째 (CLAUDE.md §4 개정 후).
 *
 * 본문 초안 허용 + 4중 가드:
 *   1. watermark — 결과물 머리·꼬리 양쪽 강제 (한 곳 누락이라도 reject)
 *   2. paragraphs[].citations — 본인 메모 인용 substring 필수 (책 본문 직접 인용 X — 저작권)
 *   3. paraphrasePromptSeed — "다시 쓰기" 1급 버튼이 다시 호출할 때 쓰는 시드
 *   4. disclaimer — 결과물 풋터 약관 한 줄
 *
 * 길이 가드:
 *   - paragraphs 4~8개 (서론·본론 2~6·결론). 너무 짧으면 가치 X, 너무 길면 학생이 안 읽음.
 *   - 각 단락 본문 80~600자 — 자기소개서·발표대본도 비슷한 호흡.
 */
export const BookReviewParagraph = z.object({
  /** 단락 역할 — 학생이 어디가 서론인지 보기 위함 */
  role: z.enum(["intro", "body", "outro"]),
  /** 단락 본문 — paragraph 단위 텍스트 */
  text: z.string().min(80).max(600),
  /** 이 단락에 박힌 인용 — 본인 메모 substring. 비면 가드 통과지만 한 도큐먼트당 1+ 강제는 서비스 레이어 */
  citations: z
    .array(
      z.object({
        /** 본인 메모 발췌 (책 본문 X — 저작권) */
        quote: z.string().min(5).max(300),
        /** "내 메모 #2" / "p.42 메모" 등 자유 라벨 */
        sourceLabel: z.string().min(1).max(40),
      }),
    )
    .max(4),
});
export type BookReviewParagraphT = z.infer<typeof BookReviewParagraph>;

export const BookReviewOutput = z.object({
  /** 머리 워터마크 — WATERMARK substring 포함 강제 */
  watermark: z.string().min(10),
  /** 작품 제목·저자 — 학생 입력 그대로 (모델이 환각 못 만들게 서비스에서 다시 검증) */
  bookTitle: z.string().min(1).max(120),
  bookAuthor: z.string().max(80),
  /** 제목 (학생이 쓸 독후감 제목 안내) */
  title: z.string().min(4).max(80),
  /** 본문 단락 */
  paragraphs: z.array(BookReviewParagraph).min(4).max(8),
  /** 다시 쓰기 시드 — paraphrase 호출 때 톤 가이드 */
  paraphrasePromptSeed: z.string().min(20).max(400),
  /** 풋터 약관 한 줄 */
  disclaimer: z.string().min(10),
});
export type BookReviewOutputT = z.infer<typeof BookReviewOutput>;

export function hasWatermark(output: { watermark?: string }): boolean {
  return typeof output.watermark === "string" && output.watermark.includes(WATERMARK);
}

export function evidenceMatches(materialFullText: string, evidence: string): boolean {
  if (!evidence || evidence.length < 10) return false;
  const norm = (s: string) => s.replace(/\s+/g, " ").trim();
  return norm(materialFullText).includes(norm(evidence));
}

export function parseModelJson<T>(schema: z.ZodType<T>, raw: string): T {
  const body = extractJsonBody(raw);
  const parsed = JSON.parse(body);
  return schema.parse(parsed);
}

function extractJsonBody(raw: string): string {
  const trimmed = raw.trim();
  // case 1: 정상 ```json ... ``` 펜스
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced) return fenced[1].trim();
  // case 2: 펜스 시작만 있고 닫힘 누락 (max_tokens 잘림 등) → ```json 이후부터
  const fencedOpen = trimmed.match(/```(?:json)?\s*([\s\S]*)$/i);
  if (fencedOpen) return fencedOpen[1].trim();
  // case 3: 펜스 없이 평문 — 첫 { 부터 마지막 } 까지
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first !== -1 && last > first) return trimmed.slice(first, last + 1);
  return trimmed;
}
