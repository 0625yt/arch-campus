/**
 * Splits question text into plain runs, math and code, so exam questions show formulas,
 * chemical equations and code the way a printed paper does.
 *
 * Conventions the prompts ask for: inline math \( … \), display math \[ … \] (also $$ … $$),
 * chemistry \ce{ … } (mhchem), inline code `…`, code blocks ```lang … ```. A single $ … $ is
 * read as math only when it looks like TeX, so "$5 and $10" stays text.
 */

/** KaTeX options shared by the paper and the quality harness. */
export const KATEX_OPTIONS = {
  throwOnError: true,
  trust: false,
  strict: "ignore",
  output: "htmlAndMathml",
  maxSize: 20,
  maxExpand: 500,
} as const;

export type RichSegment =
  | { kind: "text"; text: string }
  | { kind: "math"; tex: string; display: boolean }
  | { kind: "code"; code: string }
  | { kind: "code-block"; code: string; language: string };

const FENCE = /```([\w+#.-]*)[^\S\n]*\n([\s\S]*?)\n?```/gu;

// Display first so \[ is not read as text; then inline forms; \ce{} with one level of braces.
const MATH =
  /\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$|\\\(([\s\S]+?)\\\)|(\\ce\{(?:[^{}]|\{[^{}]*\})*\})|\$([^$\n]+?)\$|`([^`\n]+)`/gu;

const looksLikeTex = (body: string) =>
  /[\\^_{}=]/u.test(body) && !/^\s|\s$/u.test(body) && !/^\d+(?:[.,]\d+)?$/u.test(body);

export function parseRichText(raw: string): RichSegment[] {
  const out: RichSegment[] = [];
  let last = 0;
  for (const match of raw.matchAll(FENCE)) {
    if (match.index > last) out.push(...parseInline(raw.slice(last, match.index)));
    out.push({ kind: "code-block", language: match[1] || "", code: match[2] });
    last = match.index + match[0].length;
  }
  if (last < raw.length) out.push(...parseInline(raw.slice(last)));
  return merge(out);
}

function parseInline(text: string): RichSegment[] {
  const out: RichSegment[] = [];
  let last = 0;
  MATH.lastIndex = 0;
  for (let match = MATH.exec(text); match; match = MATH.exec(text)) {
    const [whole, display, dollars, inline, chem, single, code] = match;
    let segment: RichSegment | null = null;
    if (display !== undefined) segment = { kind: "math", tex: display.trim(), display: true };
    else if (dollars !== undefined) segment = { kind: "math", tex: dollars.trim(), display: true };
    else if (inline !== undefined) segment = { kind: "math", tex: inline.trim(), display: false };
    else if (chem !== undefined) segment = { kind: "math", tex: chem, display: false };
    // As in Pandoc, a $ right before a digit opens a price, not closes a formula: "$10 (plan_A),$20".
    else if (
      single !== undefined &&
      looksLikeTex(single) &&
      !/\p{Nd}/u.test(text.charAt(match.index + whole.length))
    )
      segment = { kind: "math", tex: single, display: false };
    else if (code !== undefined) segment = { kind: "code", code };
    if (!segment) {
      // "$5; solve $x^2$": the rejected pair's closing $ may open the next formula.
      // Rescan from just after the opening $, so a formula inside the rejected span survives.
      if (single !== undefined) MATH.lastIndex = match.index + 1;
      continue;
    }
    if (match.index > last) out.push({ kind: "text", text: text.slice(last, match.index) });
    out.push(segment);
    last = match.index + whole.length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

function merge(segments: RichSegment[]): RichSegment[] {
  const out: RichSegment[] = [];
  for (const segment of segments) {
    const prev = out[out.length - 1];
    if (segment.kind === "text" && prev?.kind === "text") prev.text += segment.text;
    else if (segment.kind !== "text" || segment.text) out.push(segment);
  }
  return out;
}

/** True when the text holds anything beyond plain runs. */
export const hasRichContent = (raw: string) =>
  parseRichText(raw).some((segment) => segment.kind !== "text");

export type CodeTokenKind = "plain" | "keyword" | "string" | "number" | "comment";

const KEYWORDS = new Set(
  [
    // C family, Java, JavaScript, Go, Rust
    "if else for while do switch case default break continue return function const let var",
    "class struct enum interface extends implements new delete this super public private",
    "protected static final void int long short char float double bool boolean byte",
    "unsigned signed sizeof typedef include define import export from package try catch",
    "finally throw throws async await yield true false null nullptr undefined auto fn mut",
    "match impl pub use mod go func defer chan map range type",
    // Python
    "def lambda in not and or is None True False pass elif with as global nonlocal assert",
    "raise except del print self",
    // SQL (matched case-insensitively)
    "select insert update delete create table where group by order having join left right",
    "inner outer on into values set primary key foreign references distinct limit count",
  ]
    .join(" ")
    .split(" "),
);

// One pattern per comment style: comment | string | number | word.
const CODE_SLASH =
  /(\/\/.*$|\/\*.*?\*\/)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)/gu;
const CODE_HASH =
  /(#.*$)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)/gu;
const CODE_DASH =
  /(--.*$)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)/gu;

/** A small highlighter for exam code: comments, strings, numbers and keywords. */
export function tokenizeCode(
  line: string,
  language: string,
): { kind: CodeTokenKind; text: string }[] {
  const lang = language.toLowerCase();
  const pattern = /^(?:py|python|sh|bash|shell|r|ruby|rb|yaml|yml)$/u.test(lang)
    ? CODE_HASH
    : /^(?:sql|lua|haskell|hs)$/u.test(lang)
      ? CODE_DASH
      : CODE_SLASH;
  const caseless = lang === "sql";
  const out: { kind: CodeTokenKind; text: string }[] = [];
  let last = 0;
  for (const match of line.matchAll(pattern)) {
    const [whole, comment, string, number, word] = match;
    const kind: CodeTokenKind | null = comment
      ? "comment"
      : string
        ? "string"
        : number
          ? "number"
          : word && KEYWORDS.has(caseless ? word.toLowerCase() : word)
            ? "keyword"
            : null;
    if (!kind) continue;
    if (match.index > last) out.push({ kind: "plain", text: line.slice(last, match.index) });
    out.push({ kind, text: whole });
    last = match.index + whole.length;
  }
  if (last < line.length) out.push({ kind: "plain", text: line.slice(last) });
  return out;
}

const LANGUAGE_LABEL: Record<string, string> = {
  py: "Python",
  python: "Python",
  c: "C",
  cpp: "C++",
  "c++": "C++",
  java: "Java",
  js: "JavaScript",
  javascript: "JavaScript",
  ts: "TypeScript",
  typescript: "TypeScript",
  sql: "SQL",
  go: "Go",
  rust: "Rust",
  kotlin: "Kotlin",
  swift: "Swift",
  verilog: "Verilog",
  vhdl: "VHDL",
  asm: "어셈블리",
  sh: "셸",
  bash: "셸",
  r: "R",
  matlab: "MATLAB",
  pseudo: "의사코드",
};

export const languageLabel = (language: string) =>
  LANGUAGE_LABEL[language.toLowerCase()] ?? (language ? language : "코드");
