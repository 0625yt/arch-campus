import { expressionsEquivalent } from "./expression";
import { type AnswerFormat, itemFigure, type PaperItemT } from "./schema";

/**
 * Deterministic graders for exam-paper answer formats. Pure functions shared by the
 * grade routes and tests. Lenient on spacing, case and separators, strict on content,
 * following the reference paper's input guide ("쉼표나 띄어쓰기도 됨").
 */

export interface FormatGrade {
  correct: boolean;
  /** Short Korean note shown under a wrong answer when the shape of the answer was off. */
  note?: string;
}

// "[궁물]", "/kæt/" and "궁물" are one pronunciation; the brackets are notation. Korean
// spacing is a matter of 띄어쓰기 ("제곱 법칙" = "제곱법칙"), but in other languages a space
// separates words: "every day" is not "everyday".
// Only a word in brackets is a pronunciation: "[1, 2]" is a list and keeps its brackets.
// Spaces next to punctuation never matter: "[1,2]" is "[1, 2]".
const textKey = (value: string) => {
  const bare = clean(value)
    .toLowerCase()
    .replace(/^\s*[[/]\s*([^\d,[\]/]+?)\s*[\]/]\s*$/u, "$1")
    .replace(/[.。]+$/u, "")
    .trim();
  if (/\p{Script=Hangul}/u.test(bare)) return bare.replace(/\s+/gu, "");
  return bare.replace(/\s*([,;:()[\]{}])\s*/gu, "$1").replace(/\s+/gu, " ");
};

const clean = (value: string) =>
  value
    .normalize("NFKC")
    .replace(/[−–—]/gu, "-")
    .replace(/→|->|⇒/gu, "-")
    .trim();

function parseNumber(raw: string): number | null {
  const cleaned = clean(raw);
  // "3 6" is two numbers, not 36.
  if (/[\d.]\s+[\d.]/u.test(cleaned)) return null;
  const text = cleaned
    .replace(/\s+/gu, "")
    .replace(/,(?=\d{3}\b)/gu, "")
    .toLowerCase();
  if (/^[+]?(?:inf|infinity|∞|무한대?)$/u.test(text)) return Number.POSITIVE_INFINITY;
  if (/^-(?:inf|infinity|∞|무한대?)$/u.test(text)) return Number.NEGATIVE_INFINITY;
  // Scientific notation: 1.5e10, 1.5×10^10, 1.5*10^10.
  const scientific = /^([+-]?\d+(?:\.\d+)?)(?:e|×10\^|\*10\^|x10\^)\(?([+-]?\d+)\)?$/u.exec(text);
  if (scientific) return Number(scientific[1]) * 10 ** Number(scientific[2]);
  const fraction = /^([+-]?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/u.exec(text);
  if (fraction) {
    const denominator = Number(fraction[2]);
    return denominator === 0 ? null : Number(fraction[1]) / denominator;
  }
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/u.test(text)) return null;
  return Number(text);
}

function sameNumber(a: number, b: number): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return a === b;
  // Relative only: 1.602e-19 and 0 differ, though they are close in absolute terms.
  return Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));
}

/**
 * Splits "a-c-b-d", "a, c, b, d" or "a c b d" into tokens. "acbd" splits into letters only
 * when every node name is one letter (`letters`); with names such as "ab" or "v1" a run of
 * letters is one name.
 */
export function splitTokens(raw: string, letters = true): string[] {
  const text = clean(raw)
    .replace(/[{}()[\]<>]/gu, " ")
    .trim();
  if (!text) return [];
  const parts = text.split(/[\s,，、;-]+/u).filter(Boolean);
  if (letters && parts.length === 1 && /^[A-Za-z]{2,}$/u.test(parts[0]) && parts[0].length <= 12)
    return [...parts[0]];
  return parts;
}

/**
 * Splits "ab, ac, bd", "(a,b), (a,c)" or "a-b, a-c" into edge keys. Two run-together letters
 * ("ab") only mean an edge for one-letter node names; longer names need a dash or a pair.
 */
export function splitEdges(raw: string, directed: boolean): string[] | null {
  const text = clean(raw);
  if (!text) return [];
  const pairs: string[] = [];
  const flat = text.replace(
    /\(\s*([A-Za-z0-9]{1,3})\s*,\s*([A-Za-z0-9]{1,3})\s*\)/gu,
    (_, a: string, b: string) => ` ${a}-${b} `,
  );
  for (const chunk of flat.split(/[\s,，、;]+/u).filter(Boolean)) {
    const dashed = /^([A-Za-z0-9]{1,3})-([A-Za-z0-9]{1,3})$/u.exec(chunk);
    if (dashed) {
      pairs.push(edgeKey(dashed[1], dashed[2], directed));
      continue;
    }
    if (/^[A-Za-z]{2}$/u.test(chunk)) {
      pairs.push(edgeKey(chunk[0], chunk[1], directed));
      continue;
    }
    return null;
  }
  return pairs;
}

/** One ordering of node names everywhere: case-insensitive, then exact (a < B < b < c). */
export function compareIds(a: string, b: string): number {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x !== y) return x < y ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Structured edge key "a|b"; undirected edges put the smaller name first. */
export function edgeKey(a: string, b: string, directed: boolean): string {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return directed || compareIds(x, y) <= 0 ? `${x}|${y}` : `${y}|${x}`;
}

/** Shows an edge key the way students write it: "ab" for two letters, else "v1-v2" or "1-2". */
export function formatEdge(key: string): string {
  const [x, y] = key.split("|");
  return /^[A-Za-z]$/u.test(x) && /^[A-Za-z]$/u.test(y) ? `${x}${y}` : `${x}-${y}`;
}

function ox(raw: string): "O" | "X" | null {
  const text = clean(raw).toUpperCase();
  if (["O", "○", "◯", "0", "TRUE", "T", "예", "참"].includes(text)) return "O";
  if (["X", "×", "✕", "FALSE", "F", "아니오", "거짓"].includes(text)) return "X";
  return null;
}

const lower = (tokens: string[]) => tokens.map((t) => t.toLowerCase());
const sameList = (a: string[], b: string[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);
const sameSet = (a: string[], b: string[]) => {
  const x = new Set(a);
  const y = new Set(b);
  return x.size === y.size && [...x].every((v) => y.has(v));
};

export function gradeFormat(
  item: Pick<PaperItemT, "format" | "options" | "variable"> & {
    directed?: boolean;
    /** Every node name in the figure is one letter, so "acbd" may be read as a-c-b-d. */
    letters?: boolean;
  },
  expected: string,
  submitted: string,
): FormatGrade {
  const format: AnswerFormat = item.format;
  if (!submitted.trim()) return { correct: false };

  switch (format) {
    case "select": {
      const norm = (v: string) => clean(v).replace(/\s+/gu, "").toLowerCase();
      return { correct: norm(expected) === norm(submitted) };
    }
    case "ox": {
      const mark = ox(submitted);
      if (!mark) return { correct: false, note: "O 또는 X로 답해요." };
      return { correct: mark === ox(expected) };
    }
    case "number": {
      const a = parseNumber(expected);
      const b = parseNumber(submitted);
      if (b === null) return { correct: false, note: "숫자로 적어요. 무한대는 inf." };
      return { correct: a !== null && sameNumber(a, b) };
    }
    case "number-set": {
      const parse = (v: string) =>
        clean(v)
          .replace(/^\{(.*)\}$/u, "$1")
          .split(/[\s,，;]+/u)
          .filter(Boolean)
          .map(parseNumber);
      const a = parse(expected);
      const b = parse(submitted);
      if (b.some((v) => v === null))
        return { correct: false, note: "숫자를 쉼표로 나눠 적어요. 예: 1, -5" };
      // A repeated root may be written once or twice ("-3" or "-3, -3").
      const uniq = (values: (number | null)[]) =>
        values.filter((v, i) => values.findIndex((w) => sameNumber(w!, v!)) === i) as number[];
      const x = uniq(a);
      const left = uniq(b);
      // One submitted value answers one expected value: no reuse across near neighbours.
      const correct =
        x.length === left.length &&
        x.every((v) => {
          const at = left.findIndex((w) => sameNumber(v, w));
          if (at < 0) return false;
          left.splice(at, 1);
          return true;
        });
      return { correct };
    }
    case "expression": {
      const variable = item.variable ?? "n";
      const correct = expressionsEquivalent(expected, submitted, variable);
      return correct
        ? { correct }
        : {
            correct,
            note: /[A-Za-z]/u.test(submitted.replaceAll(variable, ""))
              ? `${variable}에 대한 식으로 적어요. 예: 2*3^${variable}`
              : undefined,
          };
    }
    case "sequence":
    case "set": {
      const letters = item.letters ?? true;
      const a = lower(splitTokens(expected, letters));
      const b = lower(splitTokens(submitted, letters));
      return { correct: format === "sequence" ? sameList(a, b) : sameSet(a, b) };
    }
    case "edges":
    case "edge-sequence": {
      const directed = item.directed ?? false;
      const a = splitEdges(expected, directed) ?? [];
      const b = splitEdges(submitted, directed);
      if (!b) return { correct: false, note: "연결선은 ab, ac처럼 두 글자씩 적어요." };
      return { correct: format === "edges" ? sameSet(a, b) : sameList(a, b) };
    }
    case "text":
      // "제곱 법칙" and "제곱법칙" are one answer; so is a trailing period.
      return { correct: textKey(expected) === textKey(submitted) };
  }
}

/** Grades a paper blank with the reading rules its figure implies (direction, name length). */
export function gradePaperAnswer(
  item: PaperItemT,
  expected: string,
  submitted: string,
): FormatGrade {
  const figure = itemFigure(item);
  const ids =
    figure?.kind === "graph"
      ? figure.nodes.map((n) => n.id)
      : figure?.kind === "tree"
        ? [figure.root, ...Object.values(figure.children).flat()].filter((id): id is string =>
            Boolean(id),
          )
        : [];
  return gradeFormat(
    {
      ...item,
      directed: figure?.kind === "graph" && figure.directed,
      letters: ids.every((id) => /^[A-Za-z]$/u.test(id)),
    },
    expected,
    submitted,
  );
}
