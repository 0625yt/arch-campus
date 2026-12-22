/**
 * Small, safe arithmetic expression evaluator for expression answers.
 *
 * Supports numbers, one variable, + - * / ^, parentheses, implicit multiplication
 * (2n, 3(n+1), (n+1)(n-1), n3^n is read as n*3^n) and sqrt/ln/log/abs.
 * No eval, no property access: anything else is a parse error.
 */

type Node =
  | { t: "num"; v: number }
  | { t: "var" }
  | { t: "neg"; a: Node }
  | { t: "bin"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node }
  | { t: "fn"; name: Fn; a: Node };

type Fn = "sqrt" | "ln" | "log" | "abs";
const FUNCTIONS: readonly Fn[] = ["sqrt", "ln", "log", "abs"];

type Token =
  | { k: "num"; v: number }
  | { k: "var" }
  | { k: "fn"; name: Fn }
  | { k: "op"; v: "+" | "-" | "*" | "/" | "^" }
  | { k: "("; v?: never }
  | { k: ")"; v?: never };

export class ExpressionError extends Error {}

const SUPERSCRIPT: Record<string, string> = {
  "⁰": "0",
  "¹": "1",
  "²": "2",
  "³": "3",
  "⁴": "4",
  "⁵": "5",
  "⁶": "6",
  "⁷": "7",
  "⁸": "8",
  "⁹": "9",
  ⁿ: "n",
  ˣ: "x",
  "⁺": "+",
  "⁻": "-",
  "⁽": "(",
  "⁾": ")",
};

/** Normalizes look-alike characters and strips a leading "a_n =" or "f^-1(x) =". */
export function normalizeExpression(raw: string, variable?: "n" | "x"): string {
  let text = raw
    // Superscripts must become exponents before NFKC turns 3ⁿ into 3n.
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹ⁿˣ⁺⁻⁽⁾]+/gu, (run) => `^(${[...run].map((c) => SUPERSCRIPT[c]).join("")})`)
    .normalize("NFKC")
    .replace(/[−–—]/gu, "-")
    .replace(/[×·∙⋅]/gu, "*")
    .replace(/÷/gu, "/")
    .replace(/\*\*/gu, "^")
    .replace(/[{[]/gu, "(")
    .replace(/[}\]]/gu, ")")
    .replace(/\\cdot|\\times/gu, "*")
    .replace(/\\left|\\right|\\,|\$/gu, "")
    .trim();
  // Only a name may stand left of "=" ("a_n =", "f(x) =", "f^-1(x) ="), and only once:
  // "2x = x + 1" and "x = x + 1" are equations, not answers.
  const parts = text.split("=");
  if (parts.length > 2) throw new ExpressionError("more than one =");
  if (parts.length === 2) {
    const left = parts[0].replace(/\s+/gu, "").replace(/[ₙ]/gu, "n");
    if (!/^[A-Za-z](?:_?\(?[nx]\)?|\^\(?-1\)?\([nx]\)|\([nx]\))?$/u.test(left) || left === variable)
      throw new ExpressionError("left side is not a name");
    text = parts[1];
  }
  return text.trim();
}

function tokenize(text: string, variable: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/\s/u.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/u.test(ch)) {
      const m = /^(?:\d+(?:\.\d*)?|\.\d+)/u.exec(text.slice(i));
      if (!m) throw new ExpressionError("bad number");
      tokens.push({ k: "num", v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z\\]/u.test(ch)) {
      const m = /^\\?[A-Za-z]+/u.exec(text.slice(i))!;
      const word = m[0].replace(/^\\/u, "").toLowerCase();
      const fn = FUNCTIONS.find((f) => word === f);
      if (fn) {
        tokens.push({ k: "fn", name: fn });
        i += m[0].length;
        continue;
      }
      if (word === "pi") {
        tokens.push({ k: "num", v: Math.PI });
        i += m[0].length;
        continue;
      }
      // Single letters only: "nn" means n*n, any other letter is a mistake.
      for (const letter of word) {
        if (letter !== variable) throw new ExpressionError(`unknown symbol ${letter}`);
        tokens.push({ k: "var" });
      }
      i += m[0].length;
      continue;
    }
    if ("+-*/^".includes(ch)) {
      tokens.push({ k: "op", v: ch as "+" | "-" | "*" | "/" | "^" });
      i++;
      continue;
    }
    if (ch === "(" || ch === ")") {
      tokens.push({ k: ch });
      i++;
      continue;
    }
    throw new ExpressionError(`unexpected ${ch}`);
  }
  // Insert implicit multiplication.
  const out: Token[] = [];
  for (const token of tokens) {
    const prev = out[out.length - 1];
    // Two numbers side by side ("3 6", "2..3") are a typo, never a product.
    if (prev?.k === "num" && token.k === "num") throw new ExpressionError("numbers side by side");
    const prevEnds = prev && (prev.k === "num" || prev.k === "var" || prev.k === ")");
    const nextStarts =
      token.k === "num" || token.k === "var" || token.k === "(" || token.k === "fn";
    if (prevEnds && nextStarts) out.push({ k: "op", v: "*" });
    out.push(token);
  }
  return out;
}

function parse(tokens: Token[]): Node {
  let pos = 0;
  const peek = () => tokens[pos];
  const take = () => tokens[pos++];
  type Op = "+" | "-" | "*" | "/" | "^";
  const opAt = (...ops: Op[]): Op | null => {
    const token = peek();
    return token?.k === "op" && ops.includes(token.v) ? token.v : null;
  };

  function expr(): Node {
    let node = term();
    for (let op = opAt("+", "-"); op; op = opAt("+", "-")) {
      take();
      node = { t: "bin", op, a: node, b: term() };
    }
    return node;
  }
  function term(): Node {
    let node = unary();
    for (let op = opAt("*", "/"); op; op = opAt("*", "/")) {
      take();
      node = { t: "bin", op, a: node, b: unary() };
    }
    return node;
  }
  // Unary minus binds looser than ^: -2^n is -(2^n).
  function unary(): Node {
    const op = opAt("+", "-");
    if (!op) return power();
    take();
    return op === "-" ? { t: "neg", a: unary() } : unary();
  }
  function power(): Node {
    const base = atom();
    if (opAt("^")) {
      take();
      return { t: "bin", op: "^", a: base, b: unary() };
    }
    return base;
  }
  function atom(): Node {
    const token = take();
    if (!token) throw new ExpressionError("unexpected end");
    if (token.k === "num") return { t: "num", v: token.v };
    if (token.k === "var") return { t: "var" };
    if (token.k === "fn") {
      const arg = atom();
      return { t: "fn", name: token.name, a: arg };
    }
    if (token.k === "(") {
      const inner = expr();
      if (take()?.k !== ")") throw new ExpressionError("missing )");
      return inner;
    }
    throw new ExpressionError("unexpected token");
  }

  const tree = expr();
  if (pos !== tokens.length) throw new ExpressionError("trailing input");
  return tree;
}

function evaluate(node: Node, value: number): number {
  switch (node.t) {
    case "num":
      return node.v;
    case "var":
      return value;
    case "neg":
      return -evaluate(node.a, value);
    case "fn": {
      const a = evaluate(node.a, value);
      if (node.name === "sqrt") return Math.sqrt(a);
      if (node.name === "abs") return Math.abs(a);
      return Math.log(a);
    }
    case "bin": {
      const a = evaluate(node.a, value);
      const b = evaluate(node.b, value);
      if (node.op === "+") return a + b;
      if (node.op === "-") return a - b;
      if (node.op === "*") return a * b;
      if (node.op === "/") return a / b;
      return a ** b;
    }
  }
}

export type CompiledExpression = (value: number) => number;

export function compileExpression(raw: string, variable: "n" | "x"): CompiledExpression {
  const text = normalizeExpression(raw, variable);
  if (!text) throw new ExpressionError("empty");
  if (text.length > 200) throw new ExpressionError("too long");
  const tree = parse(tokenize(text, variable));
  return (value: number) => evaluate(tree, value);
}

const FIXED_POINTS: Record<"n" | "x", number[]> = {
  n: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  x: [-9.3, -4.1, -2.5, -1, -0.3, 0.5, 1.7, 2, 3.2, 4.5, 6.1, 9.4, 12.7],
};

/**
 * Fixed points catch the usual slips; fresh random points on every call keep a crafted
 * answer (say, a polynomial with a root at every fixed point) from passing.
 */
function samplePoints(variable: "n" | "x", random: () => number): number[] {
  const extra =
    variable === "n"
      ? Array.from({ length: 8 }, () => 10 + Math.floor(random() * 31))
      : Array.from({ length: 10 }, () => Math.round((random() * 200 - 100) * 1000) / 1000);
  return [...FIXED_POINTS[variable], ...extra];
}

function close(a: number, b: number): boolean {
  if (a === b) return true;
  // Student answers carry float noise ("(0.1+0.2-0.3)*1e6" is about 5.6e-11), so near zero
  // the tolerance is absolute. Generation separates 0 from tiny keys in the recurrence check.
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  return Math.abs(a - b) <= 1e-9 * scale;
}

const MIN_COMPARED = 5;

/**
 * True when the two expressions agree on every sample point where they are compared.
 * Being undefined where the key is defined is a mismatch, so sqrt(x)*sqrt(x) is not x on
 * the reals; for x the reverse holds too, so a function's domain must match. A narrow
 * domain such as sqrt(x-10) gets extra points until enough of them fall inside it.
 */
export function expressionsEquivalent(
  expected: string,
  submitted: string,
  variable: "n" | "x",
  random: () => number = Math.random,
): boolean {
  let f: CompiledExpression;
  let g: CompiledExpression;
  try {
    f = compileExpression(expected, variable);
    g = compileExpression(submitted, variable);
  } catch {
    return false;
  }
  let compared = 0;
  const check = (point: number): boolean => {
    const a = f(point);
    const b = g(point);
    if (!Number.isFinite(a)) return variable === "n" || !Number.isFinite(b);
    if (!Number.isFinite(b) || !close(a, b)) return false;
    compared++;
    return true;
  };
  for (const point of samplePoints(variable, random)) if (!check(point)) return false;
  for (let tries = 0; compared < MIN_COMPARED && tries < 60; tries++) {
    const point =
      variable === "n"
        ? Math.floor(random() * 60)
        : Math.round((random() * 2000 - 1000) * 1000) / 1000;
    if (!check(point)) return false;
  }
  return compared >= MIN_COMPARED;
}
