/**
 * Makes a short-answer grading spec readable: `|` separates accepted synonyms, `&` required slots.
 * Splits exactly as grade-quiz does. Anything that looks like maths or code is returned untouched.
 * Not for exam-paper questions, whose answers are already plain keys.
 */
const SLOT_SPLIT = /\s*&\s*|\s+그리고\s+/g;
const SYNONYM_SPLIT = /\n|(?<!\d),(?!\d)|;|\||또는/gi;
const PREFIX = /^정답[:：]\s*/i;

const NOT_A_SPEC = [
  /\|\||&&|<<|>>/, // code operators
  /[$`\\={}]/, // TeX, inline code, equations
  /^[|&]|[|&]$/, // |x|, &x
  /[+\-*/^<(]\|/,
  /\|\s?[A-Za-z0-9](?:\s?[+\-*/]\s?[A-Za-z0-9])*\s?\|/, // |x|, |a - b|
  /(?<![A-Za-z])[A-Z]{1,2}&[A-Z](?![A-Za-z])/, // R&D, AT&T
];

export function formatShortAnswer(answer: string): string {
  const spec = answer.replace(PREFIX, "").trim();
  if (!/[|&]/.test(spec) || NOT_A_SPEC.some((pattern) => pattern.test(spec))) return answer;

  const slots = spec
    .split(SLOT_SPLIT)
    .map((slot) =>
      slot
        .split(SYNONYM_SPLIT)
        .map((part) => part.trim().replace(PREFIX, ""))
        .filter(Boolean),
    )
    .filter((parts) => parts.length > 0);
  // A separator inside brackets, as in P(A|B), belongs to the answer itself.
  if (slots.length === 0 || slots.flat().some((part) => !isBalanced(part))) return answer;

  return slots
    .map(([first, ...rest]) => {
      const others = [...new Set(rest)].filter((part) => part !== first);
      return others.length ? `${first} (${others.join(", ")}도 정답)` : first;
    })
    .join(", ");
}

function isBalanced(text: string): boolean {
  return ["()", "[]", "（）"].every(
    ([open, close]) => text.split(open).length === text.split(close).length,
  );
}
