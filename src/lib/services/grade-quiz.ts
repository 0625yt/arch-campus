/**
 * Quiz 채점 — 순수 함수.
 *
 * 라우트(/api/quiz/[id]/submit)와 단위 테스트가 공유.
 * DB·인증·HTTP 의존 없음 — 그래서 `server-only` 안 박았다.
 *
 * 입력: questions(zod-검증된 정답), answers(사용자 선택)
 * 출력: results 배열 (저장·UI 표시용 단일 진실)
 */

import type { z } from "zod";
import type { RubricFeedbackT } from "@/lib/exam-feedback";
import { gradeFormat } from "@/lib/exam-paper/answer-grade";
import { itemFigure } from "@/lib/exam-paper/schema";
import { paperAnswerKey } from "@/lib/exam-paper/solve";
import type { QuizQuestion } from "@/lib/schemas";

export type Choice = "A" | "B" | "C" | "D";

type Question = z.infer<typeof QuizQuestion>;

export type SubmittedAnswer =
  | {
      questionId: number;
      choice: Choice;
      response?: never;
    }
  | {
      questionId: number;
      response: string;
      choice?: never;
    };

export interface GradedResult {
  examPoints?: number;
  rubricFeedback?: RubricFeedbackT;
  questionId: number;
  kind: "multiple-choice" | "short-answer" | "essay";
  correct: boolean;
  /** 정답 또는 채점 기준 */
  answer: string;
  /** 사용자가 낸 답 — 미응답이면 null */
  submitted: string | null;
  explanation: string;
  evidence: string;
  evidencePage: number | null;
  gradingNote?: string;
  /**
   * 복수 필수답(예: "둘 다 쓰세요") 부분 채점 결과.
   * 단일답·동의어형 단답에선 undefined.
   *   - matchedParts: 사용자가 맞힌 정답 조각들
   *   - missingParts: 빠뜨린 정답 조각들
   *   - requiredCount: 맞혀야 하는 총 개수
   */
  partial?: {
    matchedParts: string[];
    missingParts: string[];
    requiredCount: number;
  };
  /** 단답형 오답일 때 "내 답이 왜 틀렸는지" 한 줄 설명. */
  whyWrong?: string;
  /** 정확 일치에는 실패했지만 의미가 완전히 같아 보조 채점이 정답으로 인정한 경우. */
  llmPromoted?: boolean;
  /** 서술형 답을 모범답안 기준으로 의미 채점한 경우. */
  llmGraded?: boolean;
  /** DB 누적 결과에서 이 문제를 마지막으로 채점한 시각. API 응답에는 노출하지 않는다. */
  gradedAt?: string;
  selfAssessment?: {
    accepted: boolean;
    originalCorrect: boolean;
    originalWhyWrong?: string;
    originalGradingNote?: string;
  };
}

export interface GradedQuiz {
  score: number;
  total: number;
  results: GradedResult[];
}

/**
 * 한 attempt 채점.
 *
 * 미응답(submittedMap에 없음)은 submitted=null·correct=false로 처리.
 * 기존 동작은 미응답을 'A'로 강제했지만, 그러면 통계가 왜곡되고
 * UI에서 "내 답: A"라고 잘못 표시됨. 미응답은 미응답으로 명시.
 */
export function gradeQuiz(questions: Question[], answers: SubmittedAnswer[]): GradedQuiz {
  const submittedMap = new Map<
    number,
    {
      choice?: Choice;
      response?: string;
    }
  >(
    answers.map((a) => [
      a.questionId,
      "choice" in a ? { choice: a.choice } : { response: a.response },
    ]),
  );

  let score = 0;
  const results: GradedResult[] = questions.map((q) => {
    const submitted = submittedMap.get(q.id);
    const kind = q.kind ?? "multiple-choice";
    const graded = gradeQuestion(q, submitted);
    if (graded.correct) score++;
    return {
      questionId: q.id,
      examPoints: q.exam?.points ?? q.paper?.points,
      kind,
      correct: graded.correct,
      answer: graded.answer,
      submitted: graded.submitted,
      explanation: q.explanation,
      evidence: q.evidence ?? "",
      evidencePage: q.evidencePage ?? null,
      gradingNote: graded.gradingNote,
      partial: graded.partial,
      whyWrong: graded.whyWrong,
    };
  });

  return { score, total: questions.length, results };
}

function gradeQuestion(
  question: Question,
  submitted: { choice?: Choice; response?: string } | undefined,
): Pick<GradedResult, "correct" | "answer" | "submitted" | "gradingNote" | "partial" | "whyWrong"> {
  const kind = question.kind ?? "multiple-choice";

  if (kind === "multiple-choice") {
    const submittedChoice = submitted?.choice ?? null;
    return {
      correct: submittedChoice !== null && submittedChoice === question.answer,
      answer: question.answer,
      submitted: submittedChoice,
    };
  }

  const rawSubmitted = submitted?.response?.trim() ?? "";
  const paper = question.paper;
  if (paper && paper.format !== "text") {
    const figure = itemFigure(paper);
    const key = paperAnswerKey(paper, question.answer);
    if (!rawSubmitted) return { correct: false, answer: key, submitted: null };
    const graded = gradeFormat(
      { ...paper, directed: figure?.kind === "graph" && figure.directed },
      key,
      rawSubmitted,
    );
    return {
      correct: graded.correct,
      answer: key,
      submitted: rawSubmitted,
      whyWrong: graded.correct ? undefined : graded.note,
    };
  }

  const submittedText = normalizeText(submitted?.response ?? "");
  if (!submittedText) {
    return {
      correct: false,
      answer: question.answer,
      submitted: null,
      gradingNote:
        kind === "essay"
          ? "핵심 포인트를 직접 적어보면 더 정확하게 점검할 수 있어요."
          : "짧게라도 직접 적어보면 헷갈리는 부분을 더 빨리 잡을 수 있어요.",
    };
  }

  if (kind === "short-answer") {
    return gradeShortAnswer(question.answer, rawSubmitted, submittedText, question.stem);
  }

  const keywords = extractEssayKeywords(question.answer);
  if (keywords.length === 0) {
    const fallbackCorrect = isFreeTextMatch(question.answer, submittedText);
    return {
      correct: fallbackCorrect,
      answer: question.answer,
      submitted: submitted?.response?.trim() ?? null,
      gradingNote: fallbackCorrect
        ? "핵심 방향을 잘 짚었어요."
        : "모범답안의 핵심 방향과 빠진 포인트를 비교해 보세요.",
    };
  }

  const matched = keywords.filter((keyword) => submittedText.includes(keyword));
  const required = Math.max(1, Math.ceil(keywords.length * 0.6));
  const correct = matched.length >= required;
  const missing = keywords.filter((keyword) => !matched.includes(keyword)).slice(0, 3);

  return {
    correct,
    answer: question.answer,
    submitted: submitted?.response?.trim() ?? null,
    gradingNote: correct
      ? `핵심 포인트 ${matched.length}개를 챙겼어요.`
      : missing.length > 0
        ? `보완 포인트: ${missing.join(", ")}`
        : "핵심 포인트를 조금 더 구체적으로 적어보세요.",
  };
}

/**
 * 단답형 채점 — 단일답·동의어형(OR)과 복수 필수답(AND)을 구분해 부분 채점까지.
 *
 * 정답 표기 규약 (quiz.md):
 *   - 동의어 허용: `|` `,` `또는` 로 구분 → 하나만 맞으면 정답.
 *     예) "임계 구역 | critical section"
 *   - 복수 필수답("둘 다 쓰세요"): `&` 로 구분 → 전부 맞아야 정답, 부분 채점 노출.
 *     각 슬롯 안에서 다시 `|`로 동의어 허용 가능. 예) "あの|あ & この|こ"
 */
function gradeShortAnswer(
  answerSpec: string,
  rawSubmitted: string,
  submittedText: string,
  stem: string,
): Pick<GradedResult, "correct" | "answer" | "submitted" | "gradingNote" | "partial" | "whyWrong"> {
  const requiredSlots = parseRequiredSlots(answerSpec);
  const scriptAllowed = !violatesRequestedScript(stem, rawSubmitted);

  // 복수 필수답 — "둘 다 쓰세요" 류.
  if (requiredSlots.length > 1) {
    const submittedParts = splitUserMultiAnswer(rawSubmitted);
    const matchedParts: string[] = [];
    const missingParts: string[] = [];
    for (const slot of requiredSlots) {
      // 슬롯 안 동의어 중 하나라도 사용자 입력 어딘가와 매칭되면 그 슬롯은 맞음.
      const hit = slot.accepted.some((cand) =>
        submittedParts.some((part) => isFreeTextMatch(cand, part)),
      );
      if (hit) matchedParts.push(slot.label);
      else missingParts.push(slot.label);
    }
    const correct = scriptAllowed && missingParts.length === 0;
    return {
      correct,
      answer: answerSpec,
      submitted: rawSubmitted || null,
      partial: {
        matchedParts,
        missingParts,
        requiredCount: requiredSlots.length,
      },
      gradingNote: correct
        ? `${requiredSlots.length}개 모두 맞았어요.`
        : matchedParts.length > 0
          ? `맞은 답: ${matchedParts.join(", ")} · 빠진 답: ${missingParts.join(", ")}`
          : `정답 ${requiredSlots.length}개를 모두 놓쳤어요: ${missingParts.join(", ")}`,
      whyWrong: correct
        ? undefined
        : matchedParts.length > 0
          ? `${matchedParts.join(", ")}는 맞았지만 ${missingParts.join(", ")}를 빠뜨렸어요.`
          : `요구한 ${requiredSlots.length}개 중 맞은 게 없어요. 정답은 ${requiredSlots
              .map((s) => s.label)
              .join(", ")}예요.`,
    };
  }

  // 단일답(동의어 허용) — 기존 동작.
  const accepted = requiredSlots[0]?.accepted ?? extractAcceptedAnswers(answerSpec);
  const contextual = accepted.flatMap((candidate) => {
    const match = candidate.match(/^(.{2,}?)\s*(결합도|무결성|알고리즘|프로토콜)$/u);
    return match && stem.includes(match[2]) ? [match[1].trim()] : [];
  });
  const correct =
    scriptAllowed &&
    ([...accepted, ...contextual].some((candidate) => isFreeTextMatch(candidate, submittedText)) ||
      accepted.some((candidate) => equivalentQuantity(candidate, rawSubmitted, stem)));
  const primary = requiredSlots[0]?.label ?? accepted[0] ?? answerSpec;

  // 오답이면 — 정답과 거의 같은(가나 한 글자 차이) 경우 무엇이 다른지 콕 집어준다.
  // 실제 피드백("츠가 뭐가 달라?")처럼 촉음·요음·장음 실수를 학습으로 잇기 위함.
  let whyWrong: string | undefined;
  if (!correct) {
    const slip = diagnoseJapaneseKanaSlip(primary, rawSubmitted);
    whyWrong = slip
      ? slip
      : `적은 답 "${rawSubmitted}"은 정답 "${primary}"와 달라요. 표기·철자를 자료와 맞춰 보세요.`;
  }

  return {
    correct,
    answer: answerSpec,
    submitted: rawSubmitted || null,
    gradingNote: correct
      ? "자료 기준 정답 표현과 잘 맞아요."
      : accepted.length > 1
        ? `허용 표현 예시: ${accepted.slice(0, 3).join(", ")}`
        : "자료에 적힌 핵심 용어와 표기를 다시 확인해 보세요.",
    whyWrong,
  };
}

/**
 * 정답 스펙을 "필수 슬롯" 배열로 파싱.
 *   - `&` 또는 한국어 "그리고" 로 슬롯 구분 (복수 필수답).
 *   - 슬롯 1개면 그게 곧 단일답(내부 accepted는 동의어 OR 목록).
 */
function parseRequiredSlots(answerSpec: string): Array<{ label: string; accepted: string[] }> {
  const stripped = answerSpec.replace(/^정답[:：]\s*/i, "").trim();
  // `&` 또는 " 그리고 " 로 명시적 복수답 구분. 그 외 명시적 구분자(|, 등)는 동의어로 본다. /는 분수·단위를 보존한다.
  const slotTexts = stripped
    .split(/\s*&\s*|\s+그리고\s+/g)
    .map((s) => s.trim())
    .filter(Boolean);
  return slotTexts.map((slotText) => {
    const accepted = extractAcceptedAnswers(slotText);
    return {
      // 라벨은 동의어 목록의 첫 표현(원문 가독성용) — 정규화 전 형태를 우선.
      label: firstReadableLabel(slotText),
      accepted: accepted.length > 0 ? accepted : [normalizeText(slotText)].filter(Boolean),
    };
  });
}

/** 동의어 묶음에서 사람이 읽기 좋은 첫 표현 (정규화 전 원문 기준). */
function firstReadableLabel(slotText: string): string {
  const first = slotText.split(/\n|(?<!\d),(?!\d)|;|\||또는/gi)[0] ?? slotText;
  return first.replace(/^정답[:：]\s*/i, "").trim() || slotText.trim();
}

/** 사용자가 복수답을 입력할 때 쓰는 다양한 구분자로 split. */
function splitUserMultiAnswer(raw: string): string[] {
  const parts = raw
    // 한·일·영 구분자: 중점(・·) 쉼표(、，,) 슬래시 세미콜론 공백 "그리고/and".
    .split(/[、，,・·/;]|\s+그리고\s+|\s+and\s+|\s+/gi)
    .map((p) => normalizeText(p))
    .filter(Boolean);
  // 구분자 없이 붙여 쓴 경우(예: "あのこの")도 통째로 한 덩어리로 매칭 시도.
  if (parts.length === 0) {
    const whole = normalizeText(raw);
    return whole ? [whole] : [];
  }
  return [...new Set([...parts, normalizeText(raw)])].filter(Boolean);
}

function extractAcceptedAnswers(answer: string): string[] {
  return Array.from(
    new Set(
      answer
        .split(/\n|(?<!\d),(?!\d)|;|\||또는/gi)
        .map((part) => part.replace(/^정답[:：]\s*/i, "").trim())
        .filter(Boolean)
        .map(normalizeText)
        .filter(Boolean),
    ),
  );
}

function extractEssayKeywords(answer: string): string[] {
  const normalized = answer
    .replace(/^핵심 키워드[:：]\s*/i, "")
    .replace(/^필수 포인트[:：]\s*/i, "")
    .split(/\n|,|;|\||•|-/)
    .map((part) => normalizeText(part))
    .filter((part) => part.length >= 2);

  return Array.from(new Set(normalized)).slice(0, 8);
}

function isFreeTextMatch(candidate: string, submitted: string): boolean {
  const normalizedCandidate = normalizeText(candidate);
  const normalizedSubmitted = normalizeText(submitted);
  if (!normalizedCandidate || !normalizedSubmitted) return false;
  if (normalizedSubmitted === normalizedCandidate) return true;
  if (/^[+-]?[\d.]/u.test(normalizedCandidate)) return false;
  // Korean spacing is not a learning objective for terminology questions.
  if (
    /^[가-힣\s]+$/u.test(normalizedCandidate) &&
    normalizedCandidate.replace(/\s/g, "").length >= 2 &&
    normalizedCandidate.replace(/\s/g, "") === normalizedSubmitted.replace(/\s/g, "")
  )
    return true;
  if (/(?:아니|않|not\b|never\b)/iu.test(normalizedSubmitted)) return false;

  // "정"→"정규화", "1"→"10"처럼 정답의 짧은 접두어만 쓴 답을 맞다고 보지 않는다.
  // 특히 정답 문자열이 학생 답을 포함한다는 이유로 인정하는 역방향 포함은 금지한다.
  if (normalizedCandidate.length < 2) return false;

  // 학생이 "정답은 정규화 입니다"처럼 완전한 용어를 설명 문장 안에 쓴 경우만 허용한다.
  // 영문·숫자는 BIOS 안의 OS 같은 부분 문자열 오판정을 막기 위해 토큰 경계를 강제한다.
  const escaped = escapeRegExp(normalizedCandidate);
  const isAsciiTerm = /^[a-z0-9][a-z0-9 ._+/#-]*$/i.test(normalizedCandidate);
  const boundary = isAsciiTerm
    ? new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?:$|[^\\p{L}\\p{N}])`, "iu")
    : new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, "u");
  return boundary.test(normalizedSubmitted);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeText(value: string): string {
  return (
    katakanaToHiragana(
      value
        // 전각→반각·가나 호환 통일 (NFKC). "Ａ" → "A", 반각 가나 → 전각 등.
        // 일본어 IME가 만든 전각 영숫자·구두점 차이로 인한 오판정을 근본 차단.
        .normalize("NFKC"),
    )
      .toLowerCase()
      .replace(/[“”"'"`「」『』]/g, "")
      .replace(/[(){}[\]（）【】]/g, " ")
      // 영문 + 일본어·한국어 구두점(중점·일본쉼표·마침표 등)을 공백으로.
      .replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, "")
      .replace(/(?<!\d)\.|\.(?!\d)|[,!?~。、・·…：:;；]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/**
 * 가타카나 → 히라가나. 같은 음(あ=ア)을 표기 종류만 다르게 쓴 답을 같게 본다.
 * 일본어 단답형에서 학생이 아무 표기로 써도 음이 맞으면 인정하기 위함.
 * 장음 부호(ー)는 NFKC가 유지하므로 그대로 둔다(음 구분에 의미 있음).
 */
function katakanaToHiragana(s: string): string {
  return s.replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

/**
 * 단답형 오답이 정답과 "거의 같을" 때, 무엇이 다른지 구체적으로 짚어준다.
 *
 * 왜 필요한가: "がっこう"가 정답인데 학생이 "がつこう"(큰 つ)를 적으면 채점은
 * 정확히 오답이다. 하지만 "표기·철자를 맞춰 보세요"라고만 하면 학생은 뭐가 틀린지
 * 모른다(실제 피드백: "츠가 뭐가 달라?"). 촉음·요음·장음 같은 흔한 가나 실수를
 * 콕 집어 학습이 되게 한다.
 *
 * 반환: 구체 설명 문자열. 짚을 게 없으면(차이가 크거나 일본어가 아니면) null.
 */
function diagnoseJapaneseKanaSlip(correct: string, submitted: string): string | null {
  // 둘 다 가나가 섞여 있을 때만 — 한국어·영어 답엔 적용 안 함.
  const hasKana = (s: string) => /[ぁ-ゟァ-ヿ]/.test(s);
  if (!hasKana(correct) || !hasKana(submitted)) return null;

  // 가타카나·길이 차이를 무시하고 비교하기 위해 히라가나로 통일(단 촉음·요음 구분은 유지).
  const c = katakanaToHiragana(correct.normalize("NFKC"));
  const s = katakanaToHiragana(submitted.normalize("NFKC"));
  if (c === s) return null; // 음 같으면 애초에 정답이라 여기 안 옴

  // 길이가 같을 때: 딱 한 글자만 다른지 본다 (가장 흔한 단일 글자 실수).
  if (c.length === s.length) {
    const diffIdx: number[] = [];
    for (let i = 0; i < c.length; i++) if (c[i] !== s[i]) diffIdx.push(i);
    if (diffIdx.length === 1) {
      const i = diffIdx[0];
      const cc = c[i];
      const sc = s[i];
      // 촉음: 작은 っ(U+3063) ↔ 큰 つ(U+3064)
      if ((cc === "っ" && sc === "つ") || (cc === "つ" && sc === "っ")) {
        return cc === "っ"
          ? `정답 「${correct}」은 촉음(작은 「っ」)인데 큰 「つ」로 적으셨어요. 작은 っ는 받침처럼 다음 소리를 막아요(예: がっこう = gak-kō "각꼬-").`
          : `정답 「${correct}」은 큰 「つ」인데 촉음(작은 「っ」)으로 적으셨어요.`;
      }
      // 요음: 작은 ゃゅょ ↔ 큰 やゆよ
      const small = "ゃゅょ";
      const large = "やゆよ";
      const si = small.indexOf(cc) >= 0 || small.indexOf(sc) >= 0;
      const li = large.indexOf(cc) >= 0 || large.indexOf(sc) >= 0;
      if (si && li) {
        return `정답은 요음(작은 「${small.includes(cc) ? cc : sc}」)이에요. 작은 글자로 적어야 해요 (큰 글자로 적으면 다른 발음이 돼요).`;
      }
      // 탁점/반탁점 등 그 외 한 글자 차이 — 어느 위치인지만 짚어준다.
      return `정답 「${correct}」과 「${submitted}」은 ${i + 1}번째 글자(「${cc}」↔「${sc}」)가 달라요.`;
    }
  }

  // 길이가 1 차이 — 장음(ー)이나 한 글자 빠짐/더함.
  if (Math.abs(c.length - s.length) === 1) {
    const longer = c.length > s.length ? c : s;
    if (longer.includes("ー") || correct.includes("ー")) {
      return `장음(「ー」, 길게 빼는 소리)이 정답과 달라요. 「${correct}」의 장음 위치를 확인해 보세요.`;
    }
    return `정답 「${correct}」과 글자 수가 한 개 달라요. 빠뜨리거나 더한 가나가 없는지 보세요.`;
  }

  return null;
}

/** Only single numeric quantities: no arbitrary expression execution or loose substring match. */
function parseQuantity(raw: string) {
  const match = raw
    .normalize("NFKC")
    .replaceAll("−", "-")
    .replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, "")
    .trim()
    .match(
      /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(?:\s*\/\s*([+-]?\d+(?:\.\d+)?))?\s*(%|mm|cm|km|m|mg|kg|g|ms|s|분|초)?$/i,
    );
  if (!match || (match[2] && Number(match[2]) === 0)) return null;
  const units: Record<string, [string, number]> = {
    "%": ["number", 0.01],
    mm: ["length", 0.001],
    cm: ["length", 0.01],
    m: ["length", 1],
    km: ["length", 1000],
    mg: ["mass", 0.001],
    g: ["mass", 1],
    kg: ["mass", 1000],
    ms: ["time", 0.001],
    s: ["time", 1],
    초: ["time", 1],
    분: ["time", 60],
  };
  const unit = match[3]?.toLowerCase() ?? "";
  const [dimension, scale] = units[unit] ?? ["number", 1];
  return {
    value: (Number(match[1]) / Number(match[2] ?? 1)) * scale,
    dimension,
    unit,
    fraction: !!match[2],
  };
}

export function hasComparableNumericAnswer(expected: string, submitted: string): boolean {
  const answer = parseQuantity(expected);
  const response = parseQuantity(submitted);
  return !!answer && !!response && Number.isFinite(answer.value) && Number.isFinite(response.value);
}

function equivalentQuantity(expected: string, submitted: string, stem: string): boolean {
  const a = parseQuantity(expected);
  const b = parseQuantity(submitted);
  if (
    !a ||
    !b ||
    a.dimension !== b.dimension ||
    !Number.isFinite(a.value) ||
    !Number.isFinite(b.value)
  )
    return false;
  if (
    /분수로|소수로|백분율로|단위를.*(?:맞춰|지켜)/u.test(stem) &&
    (a.fraction !== b.fraction || a.unit !== b.unit)
  )
    return false;
  return Math.abs(a.value - b.value) <= 1e-10 * Math.max(1, Math.abs(a.value));
}

export function violatesRequestedScript(stem: string, rawSubmitted: string): boolean {
  const text = rawSubmitted.normalize("NFKC");
  return (
    (/(?:히라가나|ひらがな)(?:로|로만|로 쓰)/u.test(stem) && /[ァ-ヿ一-龯]/u.test(text)) ||
    (/(?:가타카나|カタカナ)(?:로|로만|로 쓰)/u.test(stem) && /[ぁ-ゟ一-龯]/u.test(text))
  );
}
