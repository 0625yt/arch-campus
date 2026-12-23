import { compareIds, edgeKey, formatEdge, gradePaperAnswer } from "./answer-grade";
import { compileExpression } from "./expression";
import {
  type ComputeSpecT,
  type ExamFigureT,
  type GraphFigureT,
  itemFigure,
  NEEDS_SOURCE,
  NEEDS_TARGET,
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
  /** Weight in hundredths: the schema allows two decimal places, so sums stay exact. */
  weight: number;
}

/** Weights are compared as whole hundredths, so 0.1 + 0.2 is exactly 0.3. */
const hundredths = (weight: number | undefined) => Math.round((weight ?? 1) * 100);

function adjacency(graph: GraphFigureT): Map<string, Adjacent[]> {
  const map = new Map<string, Adjacent[]>();
  for (const node of graph.nodes) map.set(node.id, []);
  for (const edge of graph.edges) {
    const weight = hundredths(edge.weight);
    map.get(edge.from)!.push({ to: edge.to, weight });
    if (!graph.directed) map.get(edge.to)!.push({ to: edge.from, weight });
  }
  for (const list of map.values()) list.sort((a, b) => compareIds(a.to, b.to));
  return map;
}

const sortedIds = (graph: GraphFigureT) => graph.nodes.map((n) => n.id).sort(compareIds);

export interface DijkstraRun {
  order: string[];
  /** Distances in hundredths. */
  dist: Map<string, number>;
  /** Two nodes shared the smallest tentative distance at a pick: the order needs a rule. */
  orderTied: boolean;
}

export function dijkstra(graph: GraphFigureT, source: string): DijkstraRun | null {
  if (graph.edges.some((e) => (e.weight ?? 1) < 0)) return null;
  const adj = adjacency(graph);
  if (!adj.has(source)) return null;
  const dist = new Map<string, number>(
    sortedIds(graph).map((id) => [id, Number.POSITIVE_INFINITY]),
  );
  const done = new Set<string>();
  const order: string[] = [];
  let orderTied = false;
  dist.set(source, 0);
  while (done.size < dist.size) {
    // Find the minimum first, then count who shares it: a larger value seen earlier in the
    // scan is not a rival.
    let min = Number.POSITIVE_INFINITY;
    for (const [id, d] of dist) if (!done.has(id) && d < min) min = d;
    if (!Number.isFinite(min)) break;
    const candidates = [...dist].filter(([id, d]) => !done.has(id) && d === min);
    if (candidates.length > 1) orderTied = true;
    const pick = candidates.map(([id]) => id).sort(compareIds)[0];
    done.add(pick);
    order.push(pick);
    for (const { to, weight } of adj.get(pick)!) {
      const candidate = min + weight;
      if (candidate < dist.get(to)!) dist.set(to, candidate);
    }
  }
  return { order, dist, orderTied };
}

/**
 * The shortest path to `target` when it is the only one: walking back from the target,
 * every node must have exactly one tight incoming edge (dist[u] + w = dist[v]). Zero-weight
 * edges into an already settled node count, so a later equal route is never missed.
 */
function uniqueShortestPath(
  graph: GraphFigureT,
  run: DijkstraRun,
  source: string,
  target: string,
): string[] | null {
  const incoming = new Map<string, { from: string; weight: number }[]>();
  for (const edge of graph.edges) {
    const weight = hundredths(edge.weight);
    const add = (from: string, to: string) => {
      if (!incoming.has(to)) incoming.set(to, []);
      incoming.get(to)!.push({ from, weight });
    };
    add(edge.from, edge.to);
    if (!graph.directed) add(edge.to, edge.from);
  }
  const path = [target];
  const onPath = new Set([target]);
  let node = target;
  while (node !== source) {
    const d = run.dist.get(node)!;
    const tight = (incoming.get(node) ?? []).filter(
      ({ from, weight }) => run.dist.get(from)! + weight === d,
    );
    if (tight.length !== 1 || onPath.has(tight[0].from)) return null;
    node = tight[0].from;
    onPath.add(node);
    path.unshift(node);
  }
  return path;
}

interface PickedEdge {
  key: string;
  /** Weight in hundredths. */
  weight: number;
}

/**
 * Kruskal's picks in order. `tied` when, within one weight, two or more edges could still
 * join different components: then the order (or even the set) depends on a rule.
 */
function kruskal(graph: GraphFigureT): { picked: PickedEdge[]; tied: boolean } | null {
  if (graph.directed) return null;
  const parent = new Map(graph.nodes.map((n) => [n.id, n.id]));
  const find = (x: string): string => {
    while (parent.get(x) !== x) x = parent.get(x)!;
    return x;
  };
  const edges = graph.edges
    .map((e) => ({ key: edgeKey(e.from, e.to, false), weight: hundredths(e.weight), e }))
    .sort((a, b) => a.weight - b.weight || compareIds(a.key, b.key));
  const picked: PickedEdge[] = [];
  let tied = false;
  for (let i = 0; i < edges.length; ) {
    let j = i;
    while (j < edges.length && edges[j].weight === edges[i].weight) j++;
    const open = edges.slice(i, j).filter(({ e }) => find(e.from) !== find(e.to));
    if (open.length > 1) tied = true;
    for (const { key, weight, e } of open) {
      const x = find(e.from);
      const y = find(e.to);
      if (x === y) continue;
      parent.set(x, y);
      picked.push({ key, weight });
    }
    i = j;
  }
  return picked.length === graph.nodes.length - 1 ? { picked, tied } : null;
}

/** Prim's picks in order; `tied` when two crossing edges share the smallest weight. */
function prim(graph: GraphFigureT, source: string): { picked: PickedEdge[]; tied: boolean } | null {
  if (graph.directed || !graph.nodes.some((n) => n.id === source)) return null;
  const inTree = new Set([source]);
  const picked: PickedEdge[] = [];
  let tied = false;
  while (inTree.size < graph.nodes.length) {
    const crossing = graph.edges
      .filter((edge) => inTree.has(edge.from) !== inTree.has(edge.to))
      .map((edge) => ({
        key: edgeKey(edge.from, edge.to, false),
        weight: hundredths(edge.weight),
        node: inTree.has(edge.from) ? edge.to : edge.from,
      }));
    if (!crossing.length) return null;
    const min = Math.min(...crossing.map((c) => c.weight));
    const best = crossing.filter((c) => c.weight === min).sort((a, b) => compareIds(a.key, b.key));
    if (best.length > 1) tied = true;
    inTree.add(best[0].node);
    picked.push({ key: best[0].key, weight: best[0].weight });
  }
  return { picked, tied };
}

/** DFS or BFS in name order; `tied` when a step had two unvisited neighbours to choose from. */
function traverse(graph: GraphFigureT, source: string, kind: "dfs" | "bfs") {
  const adj = adjacency(graph);
  if (!adj.has(source)) return null;
  const order: string[] = [];
  const edges: string[] = [];
  const seen = new Set<string>();
  let tied = false;
  if (kind === "dfs") {
    const visit = (node: string) => {
      seen.add(node);
      order.push(node);
      for (;;) {
        const next = adj.get(node)!.filter(({ to }) => !seen.has(to));
        if (!next.length) return;
        if (next.length > 1) tied = true;
        edges.push(edgeKey(node, next[0].to, graph.directed));
        visit(next[0].to);
      }
    };
    visit(source);
  } else {
    const queue = [source];
    seen.add(source);
    while (queue.length) {
      const node = queue.shift()!;
      order.push(node);
      const next = adj.get(node)!.filter(({ to }) => !seen.has(to));
      if (next.length > 1) tied = true;
      for (const { to } of next) {
        seen.add(to);
        edges.push(edgeKey(node, to, graph.directed));
        queue.push(to);
      }
    }
  }
  return { order, edges, tied };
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
const formatHundredths = (value: number) => String(value / 100);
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
      if (spec.algo === "dijkstra-distance") return formatHundredths(distance);
      // Two equally short paths make "the shortest path" ill posed: no tie rule fixes it.
      const path = uniqueShortestPath(graph, run, source, spec.target);
      return path ? dash(path) : null;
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
      // The total is the same for every minimum spanning tree, ties or not.
      const run = kruskal(graph);
      if (!run) return null;
      return formatHundredths(run.picked.reduce((sum, p) => sum + p.weight, 0));
    }
    case "dfs-order":
    case "dfs-edges":
    case "bfs-order":
    case "bfs-edges": {
      const run = traverse(graph, source, spec.algo.startsWith("dfs") ? "dfs" : "bfs");
      if (!run || (run.tied && !lexicographic)) return null;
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

export function closedFormMatchesRecurrence(
  spec: RecurrenceSpecT,
  closedForm: string,
  random: () => number = Math.random,
): boolean {
  const start = Math.min(...spec.initial.map((t) => t.n));
  const terms = recurrenceTerms(spec.coefficients, spec.initial, start + 40);
  if (!terms) return false;
  // The first 15 terms plus a few later ones picked afresh each time, so a closed form
  // padded with (n)(n-1)…(n-14) cannot pass.
  for (const [n] of terms) {
    if (n <= start + 14) continue;
    if (random() > 0.2) terms.delete(n);
  }
  let f: (n: number) => number;
  try {
    f = compileExpression(closedForm, "n");
  } catch {
    return false;
  }
  // Float noise grows with the terms computed so far, so each term's floor scales with the
  // largest term up to it, not with the whole sequence: a later 10^27 must not excuse a
  // wrong a₀ = 1e-13.
  let magnitude = 0;
  for (const [n, value] of [...terms].sort((a, b) => a[0] - b[0])) {
    magnitude = Math.max(magnitude, Math.abs(value));
    const got = f(n);
    if (!Number.isFinite(got)) return false;
    if (Math.abs(got - value) > 1e-6 * Math.max(Math.abs(got), Math.abs(value)) + 1e-12 * magnitude)
      return false;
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
    // The computed key must read back in its own format, or no student answer could match.
    if (!gradePaperAnswer(item, answer, answer).correct)
      return { status: "failed", reason: "figure cannot answer this" };
    const agreed = gradePaperAnswer(item, answer, modelAnswer).correct;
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
 *
 * When the solver declines (a tie the question does not settle), the stored key stands.
 * Generation never stores such an item (draftToQuestions drops it), so this only covers a
 * stored quiz whose figure a later, stricter solver reads as ill posed: its key was the
 * solver's own answer when it was saved, and failing every student would be worse.
 */
export function paperAnswerKey(item: PaperItemT, storedAnswer: string): string {
  const figure = itemFigure(item);
  if (!item.compute || !figure) return storedAnswer;
  // A paper saved before endpoints were required: recomputing from a guessed start would
  // overwrite a key that was right for the question the student read.
  if (
    (NEEDS_SOURCE.has(item.compute.algo) && !item.compute.source) ||
    (NEEDS_TARGET.has(item.compute.algo) && !item.compute.target)
  )
    return storedAnswer;
  return solveCompute(figure, item.compute) ?? storedAnswer;
}

/**
 * Grades one paper blank. Computed items use the computed key; a recurrence item is right
 * when the student's closed form reproduces the recurrence itself, whatever the stored key.
 */
export function gradePaperItem(
  item: PaperItemT,
  storedAnswer: string,
  submitted: string,
): { key: string; correct: boolean; note?: string } {
  const key = paperAnswerKey(item, storedAnswer);
  if (item.recurrence && item.format === "expression") {
    const shaped = gradePaperAnswer(item, key, submitted);
    return {
      key,
      correct: closedFormMatchesRecurrence(item.recurrence, submitted),
      note: shaped.correct ? undefined : shaped.note,
    };
  }
  const graded = gradePaperAnswer(item, key, submitted);
  return { key, correct: graded.correct, note: graded.correct ? undefined : graded.note };
}
