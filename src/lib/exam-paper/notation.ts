/**
 * Draft text sometimes writes formulas as plain text ("H2O", "10^16", "n_i^2") although the
 * prompt asks for \ce{…} and \( … \). This wraps those tokens so the paper renders them as an
 * exam would, and leaves anything already inside math, code or a node name alone.
 */

const ELEMENTS = new Set(
  (
    "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As " +
    "Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu " +
    "Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np " +
    "Pu Am Cm Bk Cf Es Fm Md No Lr"
  ).split(" "),
);

// Spans that already render (math, chemistry, inline code) or that must stay as typed.
const PROTECTED =
  /\\\[[\s\S]+?\\\]|\$\$[\s\S]+?\$\$|\\\([\s\S]+?\\\)|\\ce\{(?:[^{}]|\{[^{}]*\})*\}|\$[^$\n]+?\$|`[^`\n]+`/gu;

// "H2O", "2H2O", "Fe2O3", "(NH4)2SO4": element symbols with counts, at least one count.
const FORMULA =
  /(?<![A-Za-z0-9_\\{^(])\d*(?:[A-Z][a-z]?\d*|\((?:[A-Z][a-z]?\d*)+\)\d*)+(?![A-Za-z0-9_^{(+-])/gu;
// "10^16", "n_i^2", "e^{V/V_T}", and whole runs such as "r^2 - 5r + 6 = 0", so one formula
// renders as one formula and not as "\(r^2\) - 5r + 6".
const RUN =
  /(?<![A-Za-z0-9\u0370-\u03FF\\{_])[A-Za-z0-9.\u0370-\u03FF]+(?:[_^](?:\{[^{}\n]*\}|-?[A-Za-z0-9.\u0370-\u03FF]+))*(?:\s*[=+\-−*/<>≤≥]\s*[A-Za-z0-9.\u0370-\u03FF]+(?:[_^](?:\{[^{}\n]*\}|-?[A-Za-z0-9.\u0370-\u03FF]+))*)*(?![A-Za-z0-9\u0370-\u03FF{_])/gu;

// snake_case names are code, not subscripts: "read_int", "append_item".
const IDENTIFIER = /[A-Za-z]{2,}_[A-Za-z]{2,}/u;

/** TeX raises one character: "10^20" and "cm^-3" need braces, or they read 10²0 and cm⁻3. */
const braceScripts = (tex: string) =>
  tex.replace(/([_^])(-[A-Za-z0-9.]+|[A-Za-z0-9.]{2,})/gu, "$1{$2}");
/** Inside written math: brace multi-digit scripts and spell 1e15 as 1 \times 10^{15}. */
const tidyMath = (tex: string) =>
  /\\verb|\\text/u.test(tex)
    ? tex
    : tex
        .replace(/([_^])(-?\d+(?:\.\d+)?)(?![\d.}])/gu, (whole, mark: string, value: string) =>
          value.length > 1 ? `${mark}{${value}}` : whole,
        )
        .replace(/(?<![A-Za-z\d.])(\d+(?:\.\d+)?)e(-?\d+)(?![\w.])/gu, "$1 \\times 10^{$2}");

const ELEMENTAL = new Set(["H2", "N2", "O2", "O3", "F2", "Cl2", "Br2", "I2", "P4", "S8"]);

function isFormula(token: string): boolean {
  const body = token.replace(/^\d+/u, "");
  if (!/\d/u.test(body)) return false;
  // A lone symbol with a count is a variable ("V1", "M2", "C1") unless it is an elemental
  // molecule students write that way.
  if (/^[A-Z][a-z]?\d+$/u.test(body)) return ELEMENTAL.has(body);
  const atoms = body.match(/[A-Z][a-z]?/gu) ?? [];
  return atoms.length > 0 && atoms.every((symbol) => ELEMENTS.has(symbol));
}

function wrapPlain(text: string, keep: ReadonlySet<string>): string {
  return text
    .replace(RUN, (token: string, offset: number, whole: string) => {
      if (!/[_^]/u.test(token) || keep.has(token) || IDENTIFIER.test(token)) return token;
      // "fib_memo(3)" is a call, not a subscript.
      if (whole.charAt(offset + token.length) === "(" && /^[A-Za-z]{2,}_/u.test(token))
        return token;
      return `\\(${braceScripts(token)}\\)`;
    })
    .replace(FORMULA, (token, offset: number, whole: string) => {
      if (keep.has(token) || !isFormula(token)) return token;
      // Already inside a \( … \) the first pass just added.
      const before = whole.lastIndexOf("\\(", offset);
      if (before >= 0 && whole.indexOf("\\)", before) > offset) return token;
      return `\\ce{${token}}`;
    });
}

/** Wraps plain formulas in `text`; `keep` names tokens to leave alone, such as node ids. */
export function wrapNotation(text: string, keep: ReadonlySet<string> = new Set()): string {
  if (!text) return text;
  type Piece = { kind: "math" | "other" | "plain"; text: string };
  const pieces: Piece[] = [];
  let last = 0;
  for (const match of text.matchAll(PROTECTED)) {
    const span = match[0];
    if (match.index > last) pieces.push({ kind: "plain", text: text.slice(last, match.index) });
    const inline = span.startsWith("\\(") && span.endsWith("\\)");
    pieces.push(inline ? { kind: "math", text: tidyMath(span) } : { kind: "other", text: span });
    last = match.index + span.length;
  }
  if (last < text.length) pieces.push({ kind: "plain", text: text.slice(last) });
  // Wrapping plain text may produce new inline math; split it back out so it can join too.
  const expanded: Piece[] = [];
  for (const piece of pieces) {
    if (piece.kind !== "plain") {
      expanded.push(piece);
      continue;
    }
    const wrapped = wrapPlain(piece.text, keep);
    let at = 0;
    for (const m of wrapped.matchAll(/\\\([\s\S]+?\\\)/gu)) {
      if (m.index > at) expanded.push({ kind: "plain", text: wrapped.slice(at, m.index) });
      expanded.push({ kind: "math", text: m[0] });
      at = m.index + m[0].length;
    }
    if (at < wrapped.length) expanded.push({ kind: "plain", text: wrapped.slice(at) });
  }
  // "\(a_n\) = \(5a_{n-1}\)" is one equation split in two. A \color would spill into the
  // next piece, so those stay apart; code spans never join.
  const joinable = (p: Piece | undefined) => p?.kind === "math" && !/\\color/u.test(p.text);
  const out: Piece[] = [];
  for (const piece of expanded) {
    const prev = out[out.length - 1];
    const gap = out[out.length - 2];
    if (
      joinable(piece) &&
      prev?.kind === "plain" &&
      /^\s*[=+\-−*/<>≤≥×·]\s*$/u.test(prev.text) &&
      joinable(gap)
    ) {
      out.splice(-2, 2);
      gap!.text = `${gap!.text.slice(0, -2)}${prev.text}${piece.text.slice(2)}`;
      out.push(gap!);
      continue;
    }
    out.push(piece);
  }
  return out.map((p) => p.text).join("");
}
