import { compareIds, edgeKey, formatEdge, gradeFormat } from "./answer-grade";
import { compileExpression } from "./expression";
import {
  type ComputeSpecT,
  type ExamFigureT,
  type GraphFigureT,
  itemFigure,
  type PaperItemT,
  type RecurrenceSpecT,
  type TreeFigureT,
} from "./schema";

/**
 * Computes exam answers from figure data so graph and tree answers never depend on the model.
 * Ties are broken by name (사전적 순서) only when the question says so (`ties`); otherwise a
 * tie that changes the answer makes the question ill posed and the solver returns null.
 * Returns the answer string in the paper's input format, or null when the question is ill
 * posed for the figure (unreachable target, disconnected graph for an MST, ...).
 */

interface Adjacent {
  to: string;
  weight: number;
}

/** Weights are compared with a tolerance, so 0.1 + 0.2 ties with 0.3. */
const EPS = 1e-9;
const same = (a: number, b: number) =>
  Number.isFinite(a) && Number.isFinite(b)
    ? Math.abs(a - b) <= EPS * Math.max(1, Math.abs(a), Math.abs(b))
    : a === b;
const less = (a: number, b: number) => a < b && !same(a, b);

function adjacency(graph: GraphFigureT): Map<string, Adjacent[]> {
  const map = new Map<string, Adjacent[]>();
  for (const node of graph.nodes) map.set(node.id, []);
  for (const edge of graph.edges) {
    const weight = edge.weight ?? 1;
    map.get(edge.from)!.push({ to: edge.to, weight });
    if (!graph.directed) map.get(edge.to)!.push({ to: edge.from, weight });
  }
  for (const list of map.values()) list.sort((a, b) => compareIds(a.to, b.to));
  return map;
}

const sortedIds = (graph: GraphFigureT) => graph.nodes.map((n) => n.id).sort(compareIds);

export interface DijkstraRun {
  order: string[];
  dist: Map<string, number>;
  prev: Map<string, string>;
  /** A pick had an equal-distance rival: the order depends on a tie rule. */
  orderTied: boolean;
  /** Nodes reached by more than one shortest path. */
  multiPath: Set<string>;
}

export function dijkstra(graph: GraphFigureT, source: string): DijkstraRun | null {
  if (graph.edges.some((e) => (e.weight ?? 1) < 0)) return null;
  const adj = adjacency(graph);
  if (!adj.has(source)) return null;
  const dist = new Map<string, number>(
    sortedIds(graph).map((id) => [id, Number.POSITIVE_INFINITY]),
  );
  const prev = new Map<string, string>();
  const multiPath = new Set<string>();
  const done = new Set<string>();
  const order: string[] = [];
  let orderTied = false;
  dist.set(source, 0);
  while (done.size < dist.size) {
    let pick: string | null = null;
    for (const [id, d] of dist) {
      if (done.has(id) || !Number.isFinite(d)) continue;
      if (pick === null || less(d, dist.get(pick)!)) pick = id;
      else if (same(d, dist.get(pick)!)) {
        orderTied = true;
        if (compareIds(id, pick) < 0) pick = id;
      }
    }
    if (pick === null) break;
    done.add(pick);
    order.push(pick);
    for (const { to, weight } of adj.get(pick)!) {
      if (done.has(to)) continue;
      const candidate = dist.get(pick)! + weight;
      if (less(candidate, dist.get(to)!)) {
        dist.set(to, candidate);
        prev.set(to, pick);
        if (multiPath.has(pick)) multiPath.add(to);
        else multiPath.delete(to);
      } else if (same(candidate, dist.get(to)!)) {
        multiPath.add(to);
      }
    }
  }
  return { order, dist, prev, orderTied, multiPath };
}

interface PickedEdge {
  key: string;
  weight: number;
}

/** Kruskal's picks in order; `tied` when equal weights made the order a matter of rule. */
function kruskal(graph: GraphFigureT): { picked: PickedEdge[]; tied: boolean } | null {
  if (graph.directed) return null;
  const parent = new Map(graph.nodes.map((n) => [n.id, n.id]));
  const find = (x: string): string => {
    while (parent.get(x) !== x) x = parent.get(x)!;
    return x;
  };
  const edges = graph.edges
    .map((e) => ({ key: edgeKey(e.from, e.to, false), weight: e.weight ?? 1, e }))
    .sort((a, b) => (same(a.weight, b.weight) ? compareIds(a.key, b.key) : a.weight - b.weight));
  const tied = edges.some((edge, i) => i > 0 && same(edge.weight, edges[i - 1].weight));
  const picked: PickedEdge[] = [];
  for (const { key, weight, e } of edges) {
    const x = find(e.from);
    const y = find(e.to);
    if (x === y) continue;
    parent.set(x, y);
    picked.push({ key, weight });
  }
  return picked.length === graph.nodes.length - 1 ? { picked, tied } : null;
}

function prim(graph: GraphFigureT, source: string): { picked: PickedEdge[]; tied: boolean } | null {
  if (graph.directed) return null;
  const inTree = new Set([source]);
  const picked: PickedEdge[] = [];
  let tied = false;
  while (inTree.size < graph.nodes.length) {
    let best: (PickedEdge & { node: string }) | null = null;
    for (const edge of graph.edges) {
      const a = inTree.has(edge.from);
      const b = inTree.has(edge.to);
      if (a === b) continue;
      const weight = edge.weight ?? 1;
      const key = edgeKey(edge.from, edge.to, false);
      const node = a ? edge.to : edge.from;
      if (!best || less(weight, best.weight)) best = { key, weight, node };
      else if (same(weight, best.weight)) {
        tied = true;
        if (compareIds(key, best.key) < 0) best = { key, weight, node };
      }
    }
    if (!best) return null;
    inTree.add(best.node);
    picked.push(best);
  }
  return { picked, tied };
}

function traverse(graph: GraphFigureT, source: string, kind: "dfs" | "bfs") {
  const adj = adjacency(graph);
  if (!adj.has(source)) return null;
  const order: string[] = [];
  const edges: string[] = [];
  const seen = new Set<string>();
  if (kind === "dfs") {
    const visit = (node: string) => {
      seen.add(node);
      order.push(node);
      for (const { to } of adj.get(node)!) {
        if (seen.has(to)) continue;
        edges.push(edgeKey(node, to, graph.directed));
        visit(to);
      }
    };
    visit(source);
  } else {
    const queue = [source];
    seen.add(source);
    while (queue.length) {
      const node = queue.shift()!;
      order.push(node);
      for (const { to } of adj.get(node)!) {
        if (seen.has(to)) continue;
        seen.add(to);
        edges.push(edgeKey(node, to, graph.directed));
        queue.push(to);
      }
    }
  }
  return { order, edges };
}

/** Connected over every node, isolated ones included (weakly, for directed graphs). */
function connected(graph: GraphFigureT): boolean {
  const undirected = adjacency({ ...graph, directed: false });
  const first = graph.nodes[0].id;
  const seen = new Set([first]);
  const stack = [first];
  while (stack.length) {
    for (const { to } of undirected.get(stack.pop()!)!) {
      if (!seen.has(to)) {
        seen.add(to);
        stack.push(to);
      }
    }
  }
  return seen.size === graph.nodes.length;
}

/**
 * Euler path and circuit on a connected graph (the definition in Korean lecture notes: an
 * isolated vertex makes the graph disconnected). A circuit also counts as a path, so a path
 * exists with 0 or 2 odd vertices; questions must say so when a course uses "open path only".
 */
function euler(graph: GraphFigureT, circuit: boolean): boolean {
  if (!connected(graph)) return false;
  if (graph.directed) {
    let plus = 0;
    let minus = 0;
    for (const node of graph.nodes) {
      const out = graph.edges.filter((e) => e.from === node.id).length;
      const inn = graph.edges.filter((e) => e.to === node.id).length;
      if (out - inn === 1) plus++;
      else if (inn - out === 1) minus++;
      else if (inn !== out) return false;
    }
    return circuit
      ? plus === 0 && minus === 0
      : (plus === 0 && minus === 0) || (plus === 1 && minus === 1);
  }
  const odd = graph.nodes.filter(
    (n) => graph.edges.filter((e) => e.from === n.id || e.to === n.id).length % 2 === 1,
  ).length;
  return circuit ? odd === 0 : odd === 0 || odd === 2;
}

function hamiltonCircuit(graph: GraphFigureT): boolean {
  const n = graph.nodes.length;
  if (n < 3 || n > 12) return false;
  const adj = adjacency(graph);
  const ids = sortedIds(graph);
  const start = ids[0];
  const used = new Set([start]);
  const search = (node: string): boolean => {
    if (used.size === n) return adj.get(node)!.some((a) => a.to === start);
    for (const { to } of adj.get(node)!) {
      if (used.has(to)) continue;
      used.add(to);
      if (search(to)) return true;
      used.delete(to);
    }
    return false;
  };
  return search(start);
}

function treeWalk(tree: TreeFigureT, kind: "inorder" | "preorder" | "postorder"): string[] {
  const out: string[] = [];
  const walk = (node: string | null) => {
    if (!node) return;
    const kids = tree.children[node] ?? [];
    if (kind === "preorder") out.push(node);
    if (kind === "inorder") {
      walk(kids[0] ?? null);
      out.push(node);
      for (const kid of kids.slice(1)) walk(kid);
      return;
    }
    for (const kid of kids) walk(kid);
    if (kind === "postorder") out.push(node);
  };
  walk(tree.root);
  return out;
}

function treeHeight(tree: TreeFigureT, node: string = tree.root): number {
  const kids = (tree.children[node] ?? []).filter((k): k is string => Boolean(k));
  return kids.length === 0 ? 0 : 1 + Math.max(...kids.map((k) => treeHeight(tree, k)));
}

function leaves(tree: TreeFigureT): number {
  let count = 0;
  const walk = (node: string) => {
    const kids = (tree.children[node] ?? []).filter((k): k is string => Boolean(k));
    if (kids.length === 0) count++;
    for (const kid of kids) walk(kid);
  };
  walk(tree.root);
  return count;
}

const dash = (ids: string[]) => ids.join("-");
const comma = (keys: string[]) => keys.map(formatEdge).join(", ");
const formatNumber = (value: number) => String(Math.round(value * 1e9) / 1e9);
const ox = (value: boolean) => (value ? "O" : "X");

export function solveCompute(figure: ExamFigureT, spec: ComputeSpecT): string | null {
  if (figure.kind === "tree") {
    if (spec.algo === "inorder" || spec.algo === "preorder" || spec.algo === "postorder")
      return dash(treeWalk(figure, spec.algo));
    if (spec.algo === "tree-height") return String(treeHeight(figure));
    if (spec.algo === "leaf-count") return String(leaves(figure));
    return null;
  }

  const graph = figure;
  const source = spec.source ?? sortedIds(graph)[0];
  const lexicographic = spec.ties === "lexicographic";
  switch (spec.algo) {
    case "dijkstra-order": {
      const run = dijkstra(graph, source);
      if (!run || (run.orderTied && !lexicographic)) return null;
      return dash(run.order);
    }
    case "dijkstra-path":
    case "dijkstra-distance": {
      if (!spec.target) return null;
      const run = dijkstra(graph, source);
      const distance = run?.dist.get(spec.target);
      if (!run || distance === undefined || !Number.isFinite(distance)) return null;
      if (spec.algo === "dijkstra-distance") return formatNumber(distance);
      // Two equally short paths make "the shortest path" ill posed: no tie rule fixes it.
      if (run.multiPath.has(spec.target)) return null;
      const path = [spec.target];
      while (path[0] !== source) path.unshift(run.prev.get(path[0])!);
      return dash(path);
    }
    case "kruskal-order": {
      const run = kruskal(graph);
      if (!run || (run.tied && !lexicographic)) return null;
      return comma(run.picked.map((p) => p.key));
    }
    case "prim-order": {
      const run = prim(graph, source);
      if (!run || (run.tied && !lexicographic)) return null;
      return comma(run.picked.map((p) => p.key));
    }
    case "mst-weight": {
      const run = kruskal(graph);
      if (!run) return null;
      return formatNumber(run.picked.reduce((sum, p) => sum + p.weight, 0));
    }
    case "dfs-order":
    case "dfs-edges":
    case "bfs-order":
    case "bfs-edges": {
      // Visiting order always depends on which neighbour goes first.
      if (!lexicographic) return null;
      const run = traverse(graph, source, spec.algo.startsWith("dfs") ? "dfs" : "bfs");
      if (!run) return null;
      return spec.algo.endsWith("order") ? dash(run.order) : comma(run.edges);
    }
    case "edge-count":
      return String(graph.edges.length);
    case "euler-path":
      return ox(euler(graph, false));
    case "euler-circuit":
      return ox(euler(graph, true));
    case "hamilton-circuit":
      return ox(hamiltonCircuit(graph));
    default:
      return null;
  }
}

/**
 * Checks a closed form against a linear homogeneous recurrence
 * a_n = c1·a_{n-1} + … + ck·a_{n-k} with k consecutive initial values.
 * Used to verify model-written general terms (점화식 일반항) without trusting the model.
 */
export function recurrenceTerms(
  coefficients: number[],
  initial: { n: number; value: number }[],
  upTo: number,
): Map<number, number> | null {
  const k = coefficients.length;
  if (k === 0 || initial.length !== k) return null;
  const sorted = [...initial].sort((a, b) => a.n - b.n);
  if (sorted.some((t, i) => i > 0 && t.n !== sorted[i - 1].n + 1)) return null;
  const terms = new Map(sorted.map((t) => [t.n, t.value]));
  for (let n = sorted[k - 1].n + 1; n <= upTo; n++) {
    let value = 0;
    for (let i = 1; i <= k; i++) value += coefficients[i - 1] * terms.get(n - i)!;
    terms.set(n, value);
  }
  return terms;
}

export function closedFormMatchesRecurrence(spec: RecurrenceSpecT, closedForm: string): boolean {
  const start = Math.min(...spec.initial.map((t) => t.n));
  const terms = recurrenceTerms(spec.coefficients, spec.initial, start + 14);
  if (!terms) return false;
  let f: (n: number) => number;
  try {
    f = compileExpression(closedForm, "n");
  } catch {
    return false;
  }
  for (const [n, value] of terms) {
    const got = f(n);
    if (!Number.isFinite(got)) return false;
    if (Math.abs(got - value) > 1e-6 * Math.max(1, Math.abs(value))) return false;
  }
  return true;
}

export type PaperAnswerCheck =
  | { status: "computed"; answer: string; agreed: boolean }
  | { status: "verified" }
  | { status: "failed"; reason: string }
  | { status: "unchecked" };

/**
 * Server-side answer check for one paper item. A computed answer replaces the model's;
 * a recurrence answer must reproduce the recurrence's terms; anything else is unchecked.
 */
export function checkPaperAnswer(item: PaperItemT, modelAnswer: string): PaperAnswerCheck {
  const figure = itemFigure(item);
  if (item.compute && figure) {
    const answer = solveCompute(figure, item.compute);
    if (answer === null) return { status: "failed", reason: "figure cannot answer this" };
    const directed = figure.kind === "graph" && figure.directed;
    const agreed = gradeFormat({ ...item, directed }, answer, modelAnswer).correct;
    return { status: "computed", answer, agreed };
  }
  if (item.recurrence && item.format === "expression") {
    return closedFormMatchesRecurrence(item.recurrence, modelAnswer)
      ? { status: "verified" }
      : { status: "failed", reason: "closed form does not match the recurrence" };
  }
  return { status: "unchecked" };
}

/**
 * The key a paper item is graded against: the server-computed answer when the item has a
 * compute spec, so a wrong stored key can never fail a right student answer.
 */
export function paperAnswerKey(item: PaperItemT, storedAnswer: string): string {
  const figure = itemFigure(item);
  if (!item.compute || !figure) return storedAnswer;
  return solveCompute(figure, item.compute) ?? storedAnswer;
}
