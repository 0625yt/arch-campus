import type { ExamExtractedQuestionT } from "./schemas";

export const PAST_EXAM_LIMIT = 100;
const CIRCLED = "①②③④⑤⑥⑦⑧⑨⑩";
const HANGUL = "ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊ";
export const PAST_EXAM_WATERMARK = "이 자료는 학습 보조용이며 반드시 본인이 검토·수정해야 합니다.";
const clean = (text: string) =>
  text
    .replace(/=== Page \d+ ===/g, "")
    .replace(/^\s*-\s*\d+\s*-\s*$/gm, "")
    .replace(/\[원문 텍스트 보강\]/g, "")
    .trim();
const normalize = (text: string) => text.normalize("NFKC").replace(/\s+/gu, "");

export function pastExamAnswerKeys(answer: string | null): string[] {
  return [...new Set(answer?.toUpperCase().match(/\b[A-J]\b/g) ?? [])].sort();
}
export function pastExamCorrect(selected: string, answer: string | null): boolean {
  const expected = pastExamAnswerKeys(answer);
  return expected.length > 0 && expected.join(",") === pastExamAnswerKeys(selected).join(",");
}
/** Option references refer to the original positions; keep them stable. */
export function canShufflePastChoices(q: ExamExtractedQuestionT): boolean {
  return !/[①-⑩㉠-㉭]|[ㄱ-ㅎ]\s*(?:과|와|및|번)|\b[A-J]\s*(?:번|와|과|및)|모두\s*(?:맞|옳)|위의\s*(?:모두|보기)|이상\s*모두/u.test(
    q.stem + (q.choices ?? []).map((c) => c.text).join(" "),
  );
}
export function shufflePastExam(
  questions: ExamExtractedQuestionT[],
  options: { questions: boolean; choices: boolean },
  random = Math.random,
): ExamExtractedQuestionT[] {
  const shuffled = <T>(items: T[]) => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const ordered = options.questions ? shuffled(questions) : [...questions];
  return ordered.map((q) => ({
    ...q,
    choices:
      q.choices && options.choices && canShufflePastChoices(q) ? shuffled(q.choices) : q.choices,
  }));
}

/** Conservative local reader. Unsupported layouts use the AI extraction path. */
export function readNumberedPastExam(text: string) {
  const markers = [...text.matchAll(/(?:\[\s*)?문항\s*(\d{1,6})\s*(?:\]|[.)．])/gu)];
  if (!markers.length) return null;
  const records = new Map<
    string,
    { question: ExamExtractedQuestionT; complete: boolean; supplement: boolean }
  >();
  for (let i = 0; i < markers.length; i++) {
    const start = markers[i].index!;
    const raw = clean(
      text.slice(start + markers[i][0].length, markers[i + 1]?.index ?? text.length),
    );
    const answerMark = /\[\s*정답\s*\]|정답\s*[:：]/u.exec(raw);
    const body = raw.slice(0, answerMark?.index ?? raw.length).trim();
    const circled = [...body.matchAll(/[①-⑩]/gu)];
    const hangul =
      !circled.length && /<보기>/.test(body)
        ? [...body.matchAll(/[ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊ][.)]\s*/gu)]
        : [];
    const options = circled.length ? circled : hangul;
    const labels = circled.length ? CIRCLED : HANGUL;
    const stem = body.slice(0, options[0]?.index ?? body.length).trim();
    if (stem.length < 5) return null;
    const page = [...text.slice(0, start).matchAll(/=== Page (\d+) ===/g)].at(-1)?.[1];
    const base = `${page ?? "text"}:${Number(markers[i][1])}:`;
    const supplement = text
      .slice(text.lastIndexOf("=== Page", start), start)
      .includes("[원문 텍스트 보강]");
    const priorSupplement = [...records.entries()].find(
      ([key, r]) =>
        key.startsWith(base) &&
        r.supplement !== supplement &&
        normalize(r.question.stem).slice(0, 40) === normalize(stem).slice(0, 40),
    );
    const key = priorSupplement?.[0] ?? `${base}${normalize(stem)}`;
    const answerBody = answerMark ? raw.slice(answerMark.index + answerMark[0].length).trim() : "";
    const choices = options.length
      ? options.map((m, j) => ({
          key: String.fromCharCode(65 + labels.indexOf(m[0][0])) as NonNullable<
            ExamExtractedQuestionT["choices"]
          >[number]["key"],
          text: body.slice(m.index! + m[0].length, options[j + 1]?.index ?? body.length).trim(),
          sourceLabel: m[0][0],
        }))
      : null;
    // Numbered references inside a free-text question are not choices.
    if (
      choices &&
      (choices.length < 2 ||
        choices.length > 10 ||
        choices.some((c, j) => c.key !== String.fromCharCode(65 + j) || !c.text))
    )
      return null;
    const answerPrefix = choices
      ? answerBody.match(
          /^[①-⑩ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊ](?:\s*[,，·및과와/、]\s*[①-⑩ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊ])*/u,
        )?.[0]
      : answerBody.match(/^(?:\*\*)?([OX○×]|[^\n]+?)(?=\s*(?:\[.*?해설\]|\n|$))/u)?.[0];
    const answer = choices
      ? answerPrefix
        ? [...answerPrefix.matchAll(/[①-⑩ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊ]/gu)]
            .map((m) => String.fromCharCode(65 + labels.indexOf(m[0][0])))
            .join(", ")
        : null
      : (answerPrefix?.replace(/\*\*/g, "").trim() ?? null);
    const explanation = answerPrefix
      ? answerBody
          .slice(answerBody.indexOf(answerPrefix) + answerPrefix.length)
          .replace(/^\s*\[(?:상세\s*)?해설\]\s*/u, "")
          .trim()
      : "";
    const question: ExamExtractedQuestionT = {
      id: 1,
      sourceNumber: markers[i][1],
      kind: choices
        ? "multiple-choice"
        : /서술|논하|설명하|한\s*문단/u.test(stem)
          ? "essay"
          : "short-answer",
      stem,
      choices,
      answer,
      explanation: explanation.length >= 5 ? explanation.slice(0, 2000) : null,
      sourcePageNum: page ? Number(page) : null,
      sourceQuote: text.slice(start, start + Math.min(900, markers[i][0].length + stem.length)),
      needsManualCheck: !answer,
      answerSource: "material",
    };
    const complete =
      !!answer &&
      (!choices || pastExamAnswerKeys(answer).every((k) => choices.some((c) => c.key === k)));
    const previous = records.get(key);
    // OCR supplementation may repeat a page. Prefer its complete, longest version.
    if (
      !previous ||
      (complete && !previous.complete) ||
      (complete === previous.complete &&
        body.length >
          previous.question.stem.length +
            (previous.question.choices?.reduce((n, c) => n + c.text.length, 0) ?? 0))
    )
      records.set(key, { question, complete, supplement });
  }
  const all = [...records.values()];
  if (all.some((r) => !r.complete)) return null;
  return {
    questions: all.slice(0, PAST_EXAM_LIMIT).map((r, i) => ({ ...r.question, id: i + 1 })),
    totalQuestions: all.length,
    truncated: all.length > PAST_EXAM_LIMIT,
    processedCharacters: text.length,
    totalCharacters: text.length,
    watermark: PAST_EXAM_WATERMARK,
  };
}

/** Never silently discard a choice or present a paraphrased question as verbatim. */
export function assertPastExamSource(questions: ExamExtractedQuestionT[], source: string): void {
  const original = normalize(clean(source));
  if (new Set(questions.map((q) => q.id)).size !== questions.length)
    throw new Error("기출 문항 번호가 중복됐어요.");
  for (const q of questions) {
    if (
      !original.includes(normalize(clean(q.stem))) ||
      !original.includes(normalize(clean(q.sourceQuote)))
    )
      throw new Error("문제의 원문 일치를 확인하지 못했어요.");
    if (q.kind !== "multiple-choice") continue;
    const choices = q.choices ?? [];
    if (
      choices.length < 2 ||
      new Set(choices.map((c) => c.key)).size !== choices.length ||
      choices.some((c) => !original.includes(normalize(clean(c.text))))
    )
      throw new Error("기출 보기의 원문 일치를 확인하지 못했어요.");
    const keys = pastExamAnswerKeys(q.answer);
    if (q.answer && (!keys.length || keys.some((k) => !choices.some((c) => c.key === k))))
      throw new Error("정답에 해당하는 원문 보기를 확인하지 못했어요.");
  }
}

export function isBarePastOx(text: string): boolean {
  return /^(?:[OX○×](?:\s*\((?:참|거짓|맞음|틀림|true|false)\))?|참|거짓)[.!]?$/iu.test(
    text.trim(),
  );
}
export function pastWrittenReference(q: ExamExtractedQuestionT): string {
  return q.kind === "essay" && q.answer && q.explanation && isBarePastOx(q.answer)
    ? `${q.answer}\n${q.explanation}`
    : (q.answer ?? "");
}
