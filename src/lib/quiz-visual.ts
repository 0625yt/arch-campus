import { normalizeQuizPassage, type QuizVisual, readQuizPassageTable } from "./quiz-passage";

function numericCell(cell: string): number | null {
  const value = cell.replace(/^\$(.+)\$$/u, "$1").replace(/^−/u, "-");
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/u.test(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= 1e12 ? number : null;
}

function readNetwork(passage: string) {
  const [heading, ...lines] = passage.split("\n");
  const directed = heading === "[가상 방향 그래프]";
  if (!directed && heading !== "[가상 무방향 그래프]") return null;
  if (lines.length < 2 || lines.length > 8) return null;

  const nodes = new Set<string>();
  const pairs = new Set<string>();
  const edges: { from: string; to: string; weight: number }[] = [];
  for (const line of lines) {
    const edge = /^([A-Z0-9]) (→|—) ([A-Z0-9]) \((0|[1-9]\d{0,2})\)$/u.exec(line);
    if (!edge) return null;
    const [, from, connector, to, value] = edge;
    // A single edge per pair keeps both the diagram and its weight unambiguous.
    const pair = [from, to].sort().join("");
    if (from === to || pairs.has(pair) || connector !== (directed ? "→" : "—")) return null;
    pairs.add(pair);
    nodes.add(from);
    nodes.add(to);
    edges.push({ from, to, weight: Number(value) });
  }
  if (nodes.size < 3 || nodes.size > 6) return null;
  return { type: "network" as const, directed, nodes: [...nodes], edges };
}

/** A visual is a deterministic view of the exact table or the explicitly hypothetical network. */
export function readQuizVisual(rawPassage: string, type: QuizVisual) {
  const passage = normalizeQuizPassage(rawPassage);
  if (type === "network") return readNetwork(passage);

  const table = readQuizPassageTable(passage);
  if (table?.headers.length !== 2 || table.rows.length < 2 || table.rows.length > 8) return null;
  if (!table.headers.every((header) => header && header.length <= 48)) return null;

  const points: { label: string; printedValue: string; x: number; y: number }[] = [];
  const labels = new Set<string>();
  for (const [label, printedValue] of table.rows) {
    const y = numericCell(printedValue);
    const x = type === "line-graph" ? numericCell(label) : points.length;
    if (!label || label.length > 24 || labels.has(label) || x === null || y === null) return null;
    const previous = points.at(-1);
    if (previous && x <= previous.x) return null;
    labels.add(label);
    points.push({ label, printedValue, x, y });
  }
  return { type, table, points };
}

export type QuizVisualData = NonNullable<ReturnType<typeof readQuizVisual>>;
