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
  /** At most two decimal places, so solvers add exact hundredths (0.1 + 0.2 = 0.3). */
  weight: z
    .number()
    .finite()
    .min(-999)
    .max(999)
    .refine((w) => Math.abs(w * 100 - Math.round(w * 100)) < 1e-6, "two decimal places at most")
    .optional(),
});

/** Graders read names case-insensitively, so "a" and "A" cannot both be nodes. */
function checkDistinctNames(ids: string[], ctx: z.RefinementCtx) {
  const seen = new Set<string>();
  for (const id of ids) {
    const key = id.toLowerCase();
    if (seen.has(key)) ctx.addIssue({ code: "custom", message: `duplicate node ${id}` });
    seen.add(key);
  }
}

export const GraphFigure = z
  .object({
    kind: z.literal("graph"),
    directed: z.boolean().default(false),
    nodes: z.array(GraphNode).min(2).max(12),
    edges: z.array(GraphEdge).min(1).max(30),
    caption: z.string().max(40).optional(),
  })
  .superRefine((graph, ctx) => {
    checkDistinctNames(
      graph.nodes.map((n) => n.id),
      ctx,
    );
    const ids = new Set(graph.nodes.map((n) => n.id));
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
    checkDistinctNames([...seen], ctx);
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

/** The answer format and figure each computed answer comes in. */
export const COMPUTE_SHAPE: Record<
  ComputeAlgo,
  { format: AnswerFormat; figure: "graph" | "tree" }
> = {
  "dijkstra-order": { format: "sequence", figure: "graph" },
  "dijkstra-path": { format: "sequence", figure: "graph" },
  "dijkstra-distance": { format: "number", figure: "graph" },
  "kruskal-order": { format: "edge-sequence", figure: "graph" },
  "prim-order": { format: "edge-sequence", figure: "graph" },
  "mst-weight": { format: "number", figure: "graph" },
  "dfs-order": { format: "sequence", figure: "graph" },
  "dfs-edges": { format: "edges", figure: "graph" },
  "bfs-order": { format: "sequence", figure: "graph" },
  "bfs-edges": { format: "edges", figure: "graph" },
  inorder: { format: "sequence", figure: "tree" },
  preorder: { format: "sequence", figure: "tree" },
  postorder: { format: "sequence", figure: "tree" },
  "tree-height": { format: "number", figure: "tree" },
  "leaf-count": { format: "number", figure: "tree" },
  "edge-count": { format: "number", figure: "graph" },
  "euler-path": { format: "ox", figure: "graph" },
  "euler-circuit": { format: "ox", figure: "graph" },
  "hamilton-circuit": { format: "ox", figure: "graph" },
};

/** Algorithms whose answer depends on where the walk starts or ends. */
export const NEEDS_SOURCE: ReadonlySet<ComputeAlgo> = new Set<ComputeAlgo>([
  "dijkstra-order",
  "dijkstra-path",
  "dijkstra-distance",
  "prim-order",
  "dfs-order",
  "dfs-edges",
  "bfs-order",
  "bfs-edges",
]);
export const NEEDS_TARGET: ReadonlySet<ComputeAlgo> = new Set<ComputeAlgo>([
  "dijkstra-path",
  "dijkstra-distance",
]);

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

/** Code shown with line numbers (IT, semiconductors: Verilog, assembly, SQL, ...). */
export const PaperCode = z.object({
  language: z.string().max(20),
  source: z.string().min(1).max(4000),
});
export type PaperCodeT = z.infer<typeof PaperCode>;

/** A data table (chemistry data, truth tables, timing, vocabulary). Cells may hold math. */
export const PaperTable = z
  .object({
    caption: z.string().max(60).optional(),
    header: z.array(z.string().max(60)).min(1).max(8),
    rows: z
      .array(z.array(z.string().max(120)).min(1).max(8))
      .min(1)
      .max(16),
  })
  .refine((t) => t.rows.every((row) => row.length === t.header.length), "ragged table");
export type PaperTableT = z.infer<typeof PaperTable>;

export const PaperGroup = z.object({
  no: z.number().int().positive().max(100),
  points: z.number().positive().max(100),
  /** Part heading, e.g. "Ⅰ. 함수 (6장)". Shown when it changes between groups. */
  part: z.string().max(60).optional(),
  /** Shared instruction or passage for every sub-question of this group. */
  intro: z.string().max(2500).optional(),
  /** Why the group is on the paper: a concept the student keeps missing, or a new type. */
  focus: z.enum(["weak", "new"]).optional(),
  figure: ExamFigure.optional(),
  code: PaperCode.optional(),
  table: PaperTable.optional(),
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
    /** Worked solution steps, shown after grading. Never sent to the solving view. */
    steps: z.array(z.string().min(1).max(200)).max(8).optional(),
  })
  .superRefine((item, ctx) => {
    if (item.format === "select" && !item.options)
      ctx.addIssue({ code: "custom", message: "select needs options" });
    if (item.format === "expression" && !item.variable)
      ctx.addIssue({ code: "custom", message: "expression needs a variable" });
    if (item.options) {
      const seen = new Set<string>();
      for (const option of item.options) {
        // The select grader ignores spacing and case, so "x y" and "XY" would grade alike.
        const key = option.normalize("NFKC").replace(/\s+/gu, "").toLowerCase();
        if (seen.has(key)) ctx.addIssue({ code: "custom", message: `duplicate option ${option}` });
        seen.add(key);
      }
    }
    const figure = item.figure ?? item.group.figure;
    if (item.compute) {
      const shape = COMPUTE_SHAPE[item.compute.algo];
      if (!figure) ctx.addIssue({ code: "custom", message: "compute needs a figure" });
      else if (figure.kind !== shape.figure)
        ctx.addIssue({ code: "custom", message: `${item.compute.algo} needs a ${shape.figure}` });
      else if (item.compute.algo === "inorder" && figure.kind === "tree" && !figure.binary)
        ctx.addIssue({ code: "custom", message: "inorder needs a binary tree" });
      const algo = item.compute.algo;
      // A missing start would silently default to the first node and grade a different question.
      if (NEEDS_SOURCE.has(algo) && !item.compute.source)
        ctx.addIssue({ code: "custom", message: `${algo} needs a source node` });
      if (NEEDS_TARGET.has(algo) && !item.compute.target)
        ctx.addIssue({ code: "custom", message: `${algo} needs a target node` });
      if (figure?.kind === "graph") {
        const ids = new Set(figure.nodes.map((n) => n.id));
        for (const node of [item.compute.source, item.compute.target])
          if (node && !ids.has(node))
            ctx.addIssue({ code: "custom", message: `${node} is not a node of the figure` });
      }
      if (item.format !== shape.format)
        ctx.addIssue({
          code: "custom",
          message: `${item.compute.algo} answers in ${shape.format}, not ${item.format}`,
        });
    }
    if (item.recurrence && item.format !== "expression")
      ctx.addIssue({ code: "custom", message: "recurrence answers are expressions" });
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
