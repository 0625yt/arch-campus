import { edgeKey, gradeFormat } from "./answer-grade";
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
 * Ties follow the textbook convention: lexicographic order (사전적 순서).
 * Returns the answer string in the paper's input format, or null when the question is ill
 * posed for the figure (unreachable target, disconnected graph for an MST, ...).
 */

interface Adjacent {
  to: string;
  weight: number;
}

function adjacency(graph: GraphFigureT): Map<string, Adjacent[]> {
  const map = new Map<string, Adjacent[]>();
  for (const node of graph.nodes) map.set(node.id, []);
  for (const edge of graph.edges) {
    const weight = edge.weight ?? 1;
    map.get(edge.from)!.push({ to: edge.to, weight });
    if (!graph.directed) map.get(edge.to)!.push({ to: edge.from, weight });
  }
  for (const list of map.values()) list.sort((a, b) => a.to.localeCompare(b.to));
  return map;
}

const sortedIds = (graph: GraphFigureT) =>
  graph.nodes.map((n) => n.id).sort((a, b) => a.localeCompare(b));

export interface DijkstraRun {
  order: string[];
  dist: Map<string, number>;
  prev: Map<string, string>;
}

export function dijkstra(graph: GraphFigureT, source: string): DijkstraRun | null {
  if (graph.edges.some((e) => (e.weight ?? 1) < 0)) return null;
  const adj = adjacency(graph);
  if (!adj.has(source)) return null;
  const dist = new Map<string, number>(
    sortedIds(graph).map((id) => [id, Number.POSITIVE_INFINITY]),
  );
  const prev = new Map<string, string>();
  const done = new Set<string>();
  const order: string[] = [];
  dist.set(source, 0);
  while (done.size < dist.size) {
    let pick: string | null = null;
    for (const [id, d] of dist) {
      if (done.has(id) || !Number.isFinite(d)) continue;
      if (pick === null || d < dist.get(pick)! || (d === dist.get(pick)! && id < pick)) pick = id;
    }
    if (pick === null) break;
    done.add(pick);
    order.push(pick);
    for (const { to, weight } of adj.get(pick)!) {
      if (done.has(to)) continue;
      const candidate = dist.get(pick)! + weight;
      // Strictly shorter only: an equal detour does not replace the first path found.
      if (candidate < dist.get(to)!) {
        dist.set(to, candidate);
        prev.set(to, pick);
      }
    }
  }
  return { order, dist, prev };
}

function kruskal(graph: GraphFigureT): string[] | null {
  if (graph.directed) return null;
  const parent = new Map(graph.nodes.map((n) => [n.id, n.id]));
  const find = (x: string): string => {
    while (parent.get(x) !== x) x = parent.get(x)!;
    return x;
  };
  const edges = [...graph.edges].sort(
    (a, b) =>
      (a.weight ?? 1) - (b.weight ?? 1) ||
      edgeKey(a.from, a.to, false).localeCompare(edgeKey(b.from, b.to, false)),
  );
  const picked: string[] = [];
  for (const edge of edges) {
    const x = find(edge.from);
    const y = find(edge.to);
    if (x === y) continue;
    parent.set(x, y);
    picked.push(edgeKey(edge.from, edge.to, false));
  }
  return picked.length === graph.nodes.length - 1 ? picked : null;
}

function prim(graph: GraphFigureT, source: string): string[] | null {
  if (graph.directed) return null;
  const inTree = new Set([source]);
  const picked: string[] = [];
  while (inTree.size < graph.nodes.length) {
    let best: { key: string; weight: number; node: string } | null = null;
    for (const edge of graph.edges) {
      const a = inTree.has(edge.from);
      const b = inTree.has(edge.to);
      if (a === b) continue;
      const weight = edge.weight ?? 1;
      const key = edgeKey(edge.from, edge.to, false);
      if (!best || weight < best.weight || (weight === best.weight && key < best.key))
        best = { key, weight, node: a ? edge.to : edge.from };
    }
    if (!best) return null;
    inTree.add(best.node);
    picked.push(best.key);
  }
  return picked;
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

function connectedIgnoringIsolated(graph: GraphFigureT): boolean {
  const adj = adjacency(graph);
  const active = [...adj.keys()].filter((id) => adj.get(id)!.length > 0);
  if (active.length === 0) return true;
  // Weak connectivity for directed graphs.
  const undirected = adjacency({ ...graph, directed: false });
  const seen = new Set([active[0]]);
  const stack = [active[0]];
  while (stack.length) {
    for (const { to } of undirected.get(stack.pop()!)!) {
      if (!seen.has(to)) {
        seen.add(to);
        stack.push(to);
      }
    }
  }
  return active.every((id) => seen.has(id));
}

function euler(graph: GraphFigureT, circuit: boolean): boolean {
  if (!connectedIgnoringIsolated(graph)) return false;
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
const comma = (keys: string[]) => keys.join(", ");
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
  switch (spec.algo) {
    case "dijkstra-order": {
      const run = dijkstra(graph, source);
      return run ? dash(run.order) : null;
    }
    case "dijkstra-path":
    case "dijkstra-distance": {
      if (!spec.target) return null;
      const run = dijkstra(graph, source);
      const distance = run?.dist.get(spec.target);
      if (!run || distance === undefined || !Number.isFinite(distance)) return null;
      if (spec.algo === "dijkstra-distance") return String(distance);
      const path = [spec.target];
      while (path[0] !== source) path.unshift(run.prev.get(path[0])!);
      return dash(path);
    }
    case "kruskal-order": {
      const picked = kruskal(graph);
      return picked ? comma(picked) : null;
    }
    case "prim-order": {
      const picked = prim(graph, source);
      return picked ? comma(picked) : null;
    }
    case "mst-weight": {
      const picked = kruskal(graph);
      if (!picked) return null;
      const weight = picked.reduce((sum, key) => {
        const edge = graph.edges.find((e) => edgeKey(e.from, e.to, false) === key)!;
        return sum + (edge.weight ?? 1);
      }, 0);
      return String(weight);
    }
    case "dfs-order":
    case "dfs-edges":
    case "bfs-order":
    case "bfs-edges": {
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
  const terms = recurrenceTerms(spec.coefficients, spec.initial, start + 8);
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
