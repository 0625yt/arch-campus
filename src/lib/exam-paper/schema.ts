import { z } from "zod";

/**
 * Exam-paper item metadata (12/18 redesign).
 *
 * A paper keeps the existing one-question-one-answer storage: every gradable blank is a
 * QuizQuestion, and sub-questions that share a stem or figure carry the same `group`.
 * `stem` on the question itself stays self-contained so wrong-answer notes still read on
 * their own; `prompt` is the short line shown under the group on the paper view.
 */

export const NODE_ID = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9]{1,3}$/u, "node id must be 1-3 letters or digits");

const GraphNode = z.object({
  id: NODE_ID,
  /** Position on a 0-100 grid. Missing positions fall back to a circle layout. */
  x: z.number().min(0).max(100).optional(),
  y: z.number().min(0).max(100).optional(),
});

const GraphEdge = z.object({
  from: NODE_ID,
  to: NODE_ID,
  weight: z.number().finite().min(-999).max(999).optional(),
});

export const GraphFigure = z
  .object({
    kind: z.literal("graph"),
    directed: z.boolean().default(false),
    nodes: z.array(GraphNode).min(2).max(12),
    edges: z.array(GraphEdge).min(1).max(30),
    caption: z.string().max(40).optional(),
  })
  .superRefine((graph, ctx) => {
    const ids = new Set<string>();
    for (const node of graph.nodes) {
      if (ids.has(node.id)) ctx.addIssue({ code: "custom", message: `duplicate node ${node.id}` });
      ids.add(node.id);
    }
    const pairs = new Set<string>();
    for (const edge of graph.edges) {
      if (!ids.has(edge.from) || !ids.has(edge.to))
        ctx.addIssue({
          code: "custom",
          message: `edge ${edge.from}-${edge.to} uses an unknown node`,
        });
      if (edge.from === edge.to)
        ctx.addIssue({ code: "custom", message: `self loop on ${edge.from}` });
      const key = graph.directed
        ? `${edge.from}>${edge.to}`
        : [edge.from, edge.to].sort().join("-");
      if (pairs.has(key))
        ctx.addIssue({ code: "custom", message: `duplicate edge ${edge.from}-${edge.to}` });
      pairs.add(key);
    }
  });

export const TreeFigure = z
  .object({
    kind: z.literal("tree"),
    root: NODE_ID,
    /** Ordered children. In a binary tree a missing left child is written as null. */
    children: z.record(z.string(), z.array(NODE_ID.nullable()).max(4)),
    binary: z.boolean().default(true),
    caption: z.string().max(40).optional(),
  })
  .superRefine((tree, ctx) => {
    const seen = new Set<string>([tree.root]);
    const stack = [tree.root];
    while (stack.length) {
      const node = stack.pop()!;
      const kids = tree.children[node] ?? [];
      if (tree.binary && kids.length > 2)
        ctx.addIssue({ code: "custom", message: `${node} has more than two children` });
      for (const kid of kids) {
        if (!kid) continue;
        if (seen.has(kid)) {
          ctx.addIssue({ code: "custom", message: `${kid} appears twice` });
          continue;
        }
        seen.add(kid);
        stack.push(kid);
      }
    }
    if (seen.size > 20) ctx.addIssue({ code: "custom", message: "tree is too large" });
    for (const key of Object.keys(tree.children)) {
      if (!seen.has(key))
        ctx.addIssue({ code: "custom", message: `${key} is not reachable from the root` });
    }
  });

export const ExamFigure = z.union([GraphFigure, TreeFigure]);
export type ExamFigureT = z.infer<typeof ExamFigure>;
export type GraphFigureT = z.infer<typeof GraphFigure>;
export type TreeFigureT = z.infer<typeof TreeFigure>;

export const ANSWER_FORMATS = [
  "select",
  "ox",
  "number",
  "number-set",
  "expression",
  "sequence",
  "set",
  "edges",
  "edge-sequence",
  "text",
] as const;
export type AnswerFormat = (typeof ANSWER_FORMATS)[number];

/** Answers the server computes from the figure instead of trusting the model. */
export const COMPUTE_ALGOS = [
  "dijkstra-order",
  "dijkstra-path",
  "dijkstra-distance",
  "kruskal-order",
  "prim-order",
  "mst-weight",
  "dfs-order",
  "dfs-edges",
  "bfs-order",
  "bfs-edges",
  "inorder",
  "preorder",
  "postorder",
  "tree-height",
  "leaf-count",
  "edge-count",
  "euler-path",
  "euler-circuit",
  "hamilton-circuit",
] as const;
export type ComputeAlgo = (typeof COMPUTE_ALGOS)[number];

export const ComputeSpec = z.object({
  algo: z.enum(COMPUTE_ALGOS),
  source: NODE_ID.optional(),
  target: NODE_ID.optional(),
  /** The question states the 사전적 순서 rule; without it a tie makes the item ill posed. */
  ties: z.literal("lexicographic").optional(),
});
export type ComputeSpecT = z.infer<typeof ComputeSpec>;

export const PaperHeader = z.object({
  title: z.string().min(2).max(80),
  scope: z.string().max(200).optional(),
  minutes: z.number().int().min(5).max(240).optional(),
  totalPoints: z.number().positive().max(1000).optional(),
  instructions: z.array(z.string().max(160)).max(5).optional(),
});
export type PaperHeaderT = z.infer<typeof PaperHeader>;

export const PaperGroup = z.object({
  no: z.number().int().positive().max(100),
  points: z.number().positive().max(100),
  /** Part heading, e.g. "Ⅰ. 함수 (6장)". Shown when it changes between groups. */
  part: z.string().max(60).optional(),
  /** Shared instruction or passage for every sub-question of this group. */
  intro: z.string().max(2500).optional(),
  figure: ExamFigure.optional(),
});
export type PaperGroupT = z.infer<typeof PaperGroup>;

export const RecurrenceSpec = z.object({
  coefficients: z.array(z.number().finite().min(-100).max(100)).min(1).max(3),
  initial: z
    .array(z.object({ n: z.number().int().min(0).max(5), value: z.number().finite() }))
    .min(1)
    .max(3),
});
export type RecurrenceSpecT = z.infer<typeof RecurrenceSpec>;

export const PaperItem = z
  .object({
    header: PaperHeader.optional(),
    group: PaperGroup,
    label: z.string().max(12).optional(),
    prompt: z.string().min(1).max(300),
    /** Figure for this sub-question only, when sub-questions of one group differ. */
    figure: ExamFigure.optional(),
    format: z.enum(ANSWER_FORMATS),
    options: z.array(z.string().min(1).max(80)).min(2).max(8).optional(),
    /** Variable of an expression answer. */
    variable: z.enum(["n", "x"]).optional(),
    inputHint: z.string().max(80).optional(),
    points: z.number().positive().max(100).optional(),
    compute: ComputeSpec.optional(),
    /** Lets the server check an expression answer against the recurrence it solves. */
    recurrence: RecurrenceSpec.optional(),
  })
  .superRefine((item, ctx) => {
    if (item.format === "select" && !item.options)
      ctx.addIssue({ code: "custom", message: "select needs options" });
    if (item.format === "expression" && !item.variable)
      ctx.addIssue({ code: "custom", message: "expression needs a variable" });
    if (item.compute && !item.figure && !item.group.figure)
      ctx.addIssue({ code: "custom", message: "compute needs a figure" });
  });
export type PaperItemT = z.infer<typeof PaperItem>;

/** The figure a sub-question is answered from: its own, else its group's. */
export function itemFigure(item: Pick<PaperItemT, "figure" | "group">): ExamFigureT | undefined {
  return item.figure ?? item.group.figure;
}

/** Default input hints, matched to the reference paper's input guide. */
export const FORMAT_HINT: Record<AnswerFormat, string> = {
  select: "",
  ox: "",
  number: "숫자 (무한대는 inf)",
  "number-set": "예: 1, -5",
  expression: "예: 2*3^n + (-2)^n",
  sequence: "예: a-c-b-d",
  set: "예: a, c",
  edges: "예: ab, ac, bd",
  "edge-sequence": "예: ef, bd, ac",
  text: "",
};
