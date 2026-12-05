export const QUIZ_VISUAL_TYPES = ["bar-chart", "line-graph", "network"] as const;
export type QuizVisual = (typeof QUIZ_VISUAL_TYPES)[number];

export function normalizeQuizPassage(passage: string): string {
  return passage.replace(/\r\n?/gu, "\n").replace(/^\n+|\n+$/gu, "");
}

function readLeadingDeclarations(text: string) {
  // Match simple JavaScript declarations, preserving semicolons inside string literals.
  const declaration =
    /^(?:let|const|var)[ \t]+[A-Za-z_$][\w$]*[ \t]*=(?!=)[ \t]*(?:[^;"'\x60/\\{}\r\n]|"(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*')+;/u;
  const lines: string[] = [];
  let rest = text;
  while (true) {
    const statement = declaration.exec(rest)?.[0];
    if (!statement) break;
    lines.push(statement);
    rest = rest.slice(statement.length).trimStart();
  }
  return { lines, rest };
}

export function formatQuizCode(code: string): string {
  if (code.includes("\n")) return code;
  const { lines, rest } = readLeadingDeclarations(code);
  return lines.length > 1 && !rest ? lines.join("\n") : code;
}

export function readQuizPassageCode(passage: string): string | null {
  const fenced = readQuizCodeBlock(passage);
  if (fenced !== null) return fenced;
  const { lines, rest } = readLeadingDeclarations(passage);
  return lines.length > 0 && !rest ? passage : null;
}

export function readQuizStemCode(stem: string): { code: string; question: string } | null {
  const text = normalizeQuizPassage(stem).trim();
  const fenced = /^(\x60{3}[\w+.#-]*[ \t]*\n[\s\S]*?\n\x60{3})[ \t]*\n+([\s\S]+)$/u.exec(text);
  if (fenced) {
    const code = readQuizCodeBlock(fenced[1]);
    if (code?.trim()) return { code, question: fenced[2].trim() };
  }

  const { lines, rest } = readLeadingDeclarations(text);
  if (!lines.length || !/[?？]$/u.test(rest) || /^(?:let|const|var)\s/u.test(rest)) return null;
  return { code: lines.join("\n"), question: rest };
}

export function readQuizCodeBlock(passage: string): string | null {
  return /^```[\w+.#-]*[ \t]*\n([\s\S]*?)\n```[ \t]*$/u.exec(passage)?.[1] ?? null;
}

function readTableRow(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) return null;
  return trimmed
    .slice(1, -1)
    .split(/(?<!\\)\|/u)
    .map((cell) => cell.trim().replace(/\\\|/gu, "|"));
}

/** Recognize the pipe tables emitted by document extraction. Preserve ambiguous layouts as text. */
export function readQuizPassageTable(passage: string) {
  const lines = passage.split("\n");
  const dividerAt = lines.findIndex((line, index) => {
    if (index === 0) return false;
    const divider = readTableRow(line);
    return divider && divider.length >= 2 && divider.every((cell) => /^:?-{3,}:?$/u.test(cell));
  });
  if (dividerAt === -1) return null;

  const headers = readTableRow(lines[dividerAt - 1]);
  const divider = readTableRow(lines[dividerAt]);
  if (!headers || headers.length !== divider?.length) return null;

  const rows: string[][] = [];
  let end = dividerAt + 1;
  for (; end < lines.length; end++) {
    const line = lines[end].trim();
    if (!line.startsWith("|")) break;
    const row = readTableRow(line);
    if (!row || row.length !== headers.length) return null;
    rows.push(row);
  }
  if (!rows.length) return null;

  return {
    before: lines
      .slice(0, dividerAt - 1)
      .join("\n")
      .trim(),
    headers,
    rows,
    after: lines.slice(end).join("\n").trim(),
  };
}
