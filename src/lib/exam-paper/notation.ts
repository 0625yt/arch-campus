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
// "10^16", "n_i^2", "e^{V/V_T}", "T^2".
const SCRIPT =
  /(?<![A-Za-z0-9\\{])[A-Za-z0-9.]*[A-Za-z0-9](?:[_^](?:\{[^{}\n]*\}|-?[A-Za-z0-9.]+))+(?![A-Za-z0-9{])/gu;

function isFormula(token: string): boolean {
  const body = token.replace(/^\d+/u, "");
  if (!/\d/u.test(body)) return false;
  const atoms = body.match(/[A-Z][a-z]?/gu) ?? [];
  return atoms.length > 0 && atoms.every((symbol) => ELEMENTS.has(symbol));
}

function wrapPlain(text: string, keep: ReadonlySet<string>): string {
  return text
    .replace(SCRIPT, (token) =>
      // TeX raises one character: "10^20" must become 10^{20}, not 10²0.
      keep.has(token) ? token : `\\(${token.replace(/([_^])(-?[A-Za-z0-9.]{2,})/gu, "$1{$2}")}\\)`,
    )
    .replace(FORMULA, (token, offset: number, whole: string) => {
      if (keep.has(token) || !isFormula(token)) return token;
      // Already inside a \( … \) the SCRIPT pass just added.
      const before = whole.lastIndexOf("\\(", offset);
      if (before >= 0 && whole.indexOf("\\)", before) > offset) return token;
      return `\\ce{${token}}`;
    });
}

/** Wraps plain formulas in `text`; `keep` names tokens to leave alone, such as node ids. */
export function wrapNotation(text: string, keep: ReadonlySet<string> = new Set()): string {
  if (!text) return text;
  let out = "";
  let last = 0;
  for (const match of text.matchAll(PROTECTED)) {
    out += wrapPlain(text.slice(last, match.index), keep) + match[0];
    last = match.index + match[0].length;
  }
  return out + wrapPlain(text.slice(last), keep);
}
