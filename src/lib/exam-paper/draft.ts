import { z } from "zod";
import type { QuizQuestionT } from "@/lib/schemas";
import { QuizQuestion } from "@/lib/schemas";
import { gradePaperAnswer } from "./answer-grade";
import { wrapNotation } from "./notation";
import {
  ANSWER_FORMATS,
  COMPUTE_ALGOS,
  ExamFigure,
  type ExamFigureT,
  FORMAT_HINT,
  NEEDS_SOURCE,
  NEEDS_TARGET,
  type PaperHeaderT,
  PaperItem,
  type PaperItemT,
} from "./schema";
import { checkPaperAnswer } from "./solve";

/**
 * What the model writes for an exam paper, and how it becomes stored QuizQuestions.
 *
 * Field order is deliberate: evidence → intro → figure → per item (prompt → steps → answer).
 * The model works the solution out before it commits to an answer, and the server then
 * replaces nothing silently: a computed or recurrence answer that disagrees drops the item.
 * Provider JSON schemas stay simple: no records or defaults, and as few nullable fields as
 * possible. Anthropic refuses a schema with more than 16 union-typed parameters, so plain
 * values use an empty string, an empty list, 0 or "none" for "absent"; only whole optional
 * objects (figure, code, table, compute, recurrence) are nullable. A test counts them.
 */

const DraftEdge = z.object({
  from: z.string().min(1).max(3),
  to: z.string().min(1).max(3),
  weight: z.number().describe("Edge weight; ignored when the figure is not weighted."),
  side: z
    .enum(["left", "right", "none"])
    .describe('Binary trees only: which child slot `to` takes under `from`. Otherwise "none".'),
});

const DraftFigure = z.object({
  kind: z.enum(["graph", "tree"]),
  directed: z.boolean().describe("Graphs only. Trees: false."),
  binary: z.boolean().describe("Trees only: true for a binary tree. Graphs: false."),
  weighted: z.boolean().describe("Graphs only: true when edges carry weights. Trees: false."),
  nodes: z
    .array(z.string().min(1).max(3))
    .min(2)
    .max(12)
    .describe("Node ids, 1-3 letters or digits. A tree lists its root first."),
  edges: z
    .array(DraftEdge)
    .min(1)
    .max(30)
    .describe("Graph edges, or tree parent→child links in left-to-right order."),
  caption: z.string().max(40).describe("Short caption, or empty."),
});

const DraftCompute = z.object({
  algo: z.enum(COMPUTE_ALGOS),
  source: z.string().max(3).describe("Start node id, or empty when not needed."),
  target: z.string().max(3).describe("End node id, or empty when not needed."),
  lexicographic: z
    .boolean()
    .describe("True only when the question text states the 사전적 순서 tie rule."),
});

const DraftRecurrence = z.object({
  coefficients: z
    .array(z.number())
    .min(1)
    .max(3)
    .describe("a_n = c1·a_{n-1} + c2·a_{n-2} (+ c3·a_{n-3})"),
  initial: z
    .array(z.object({ n: z.number().int(), value: z.number() }))
    .min(1)
    .max(3),
});

const DraftItem = z.object({
  label: z.string().max(12).describe('Sub-question label such as "(1)", or empty.'),
  prompt: z.string().min(1).max(300).describe("Short line shown under the group."),
  stem: z
    .string()
    .min(15)
    .max(400)
    .describe("The same sub-question as one self-contained sentence, for wrong-answer notes."),
  format: z.enum(ANSWER_FORMATS),
  options: z
    .array(z.string().min(1).max(80))
    .max(8)
    .describe("select only: 2-8 candidates. Every other format: an empty list."),
  variable: z.enum(["n", "x", "none"]).describe('expression only: n or x. Otherwise "none".'),
  compute: DraftCompute.nullable(),
  recurrence: DraftRecurrence.nullable(),
  steps: z
    .array(z.string().min(2).max(200))
    .min(1)
    .max(6)
    .describe("Worked solution shown to the student after grading, one step per line."),
  answer: z.string().min(1).max(200),
  explanation: z.string().min(20).max(500).describe("Why the answer holds, in 1-3 sentences."),
  trap: z.string().max(300).describe("The mistake students most often make here, or empty."),
});

const DraftGroup = z.object({
  no: z.number().int().min(1).max(20),
  points: z.number().min(1).max(100),
  part: z.string().max(60).describe("Part heading when the unit changes, or empty."),
  topic: z.string().min(1).max(60),
  focus: z.enum(["weak", "new"]).describe("weak: targets a listed weak spot. new: anything else."),
  difficulty: z.enum(["쉬움", "보통", "어려움"]),
  evidence: z
    .string()
    .min(10)
    .max(2000)
    .describe("A contiguous verbatim source excerpt the group is built on."),
  evidencePage: z
    .number()
    .int()
    .min(0)
    .describe("Page number only when the source shows it; otherwise 0."),
  intro: z
    .string()
    .min(5)
    .max(2500)
    .describe("Instruction, problem statement or reading passage. Math as \\( … \\)."),
  figure: DraftFigure.nullable(),
  code: z
    .object({ language: z.string().max(20), source: z.string().min(1).max(4000) })
    .nullable()
    .describe("Code the group asks about, shown with line numbers. Otherwise null."),
  table: z
    .object({
      caption: z.string().max(60).describe("Short caption, or empty."),
      header: z.array(z.string().max(60)).min(1).max(8),
      rows: z
        .array(z.array(z.string().max(120)).min(1).max(8))
        .min(1)
        .max(16),
    })
    .nullable()
    .describe("A data table the group needs. Every row has as many cells as the header."),
  items: z.array(DraftItem).min(1).max(6),
});

export const PaperDraftSchema = z.object({
  rejected: z.boolean(),
  reason: z.string().max(300).describe("Why the source was rejected; empty otherwise."),
  title: z.string().min(2).max(80),
  groups: z.array(DraftGroup).max(12),
});
export type PaperDraftT = z.infer<typeof PaperDraftSchema>;
export type DraftGroupT = z.infer<typeof DraftGroup>;
export type DraftFigureT = z.infer<typeof DraftFigure>;

/**
 * What the model is asked to return. Anthropic compiles a strict response schema into a
 * grammar and refuses one that grows too large ("compiled grammar is too large"): every
 * nullable object nested inside the group and item arrays multiplies it. So the wire
 * format has no union at all. Optional parts are flattened into plain fields with "none",
 * "" or [] for absent, and draftFromWire rebuilds the nested draft the rest of the code uses.
 */
const WireItem = z.object({
  label: DraftItem.shape.label,
  prompt: DraftItem.shape.prompt,
  stem: DraftItem.shape.stem,
  format: DraftItem.shape.format,
  options: DraftItem.shape.options,
  variable: DraftItem.shape.variable,
  computeAlgo: z
    .enum([...COMPUTE_ALGOS, "none"])
    .describe('Standard algorithm the figure answers, or "none".'),
  computeSource: z.string().max(3).describe("Start node id, or empty."),
  computeTarget: z.string().max(3).describe("End node id, or empty."),
  computeLexicographic: z
    .boolean()
    .describe("True only when the question text states the 사전적 순서 tie rule."),
  recurrenceCoefficients: z
    .array(z.number())
    .max(3)
    .describe("a_n = c1·a_{n-1} + c2·a_{n-2} (+ c3·a_{n-3}); empty when not a recurrence."),
  recurrenceInitial: z
    .array(z.object({ n: z.number().int(), value: z.number() }))
    .max(3)
    .describe("Initial terms; empty when not a recurrence."),
  steps: DraftItem.shape.steps,
  answer: DraftItem.shape.answer,
  explanation: DraftItem.shape.explanation,
  trap: DraftItem.shape.trap,
});

const WireGroup = z.object({
  no: DraftGroup.shape.no,
  points: DraftGroup.shape.points,
  part: DraftGroup.shape.part,
  topic: DraftGroup.shape.topic,
  focus: DraftGroup.shape.focus,
  difficulty: DraftGroup.shape.difficulty,
  evidence: DraftGroup.shape.evidence,
  evidencePage: DraftGroup.shape.evidencePage,
  intro: DraftGroup.shape.intro,
  figureKind: z.enum(["none", "graph", "tree"]).describe('"none" when the group has no figure.'),
  figureDirected: DraftFigure.shape.directed,
  figureBinary: DraftFigure.shape.binary,
  figureWeighted: DraftFigure.shape.weighted,
  figureNodes: z
    .array(z.string().min(1).max(3))
    .max(12)
    .describe("Node ids, 1-3 letters or digits; a tree lists its root first. Empty: no figure."),
  figureEdges: z
    .array(DraftEdge)
    .max(30)
    .describe("Graph edges, or tree parent→child links in left-to-right order."),
  figureCaption: DraftFigure.shape.caption,
  codeLanguage: z.string().max(20).describe("Language of codeSource, or empty."),
  codeSource: z
    .string()
    .max(4000)
    .describe("Code the group asks about, shown with line numbers. Empty when none."),
  tableCaption: z.string().max(60).describe("Short caption, or empty."),
  tableHeader: z.array(z.string().max(60)).max(8).describe("Column titles; empty: no table."),
  tableRows: z
    .array(z.array(z.string().max(120)).max(8))
    .max(16)
    .describe("Rows with as many cells as the header."),
  items: z.array(WireItem).min(1).max(6),
});

export const PaperDraftWire = z.object({
  rejected: PaperDraftSchema.shape.rejected,
  reason: PaperDraftSchema.shape.reason,
  title: PaperDraftSchema.shape.title,
  groups: z.array(WireGroup).max(12),
});
export type PaperDraftWireT = z.infer<typeof PaperDraftWire>;

/** Rebuilds the nested draft from the flat wire format. */
export function draftFromWire(wire: PaperDraftWireT): PaperDraftT {
  return {
    rejected: wire.rejected,
    reason: wire.reason,
    title: wire.title,
    groups: wire.groups.map((g) => ({
      no: g.no,
      points: g.points,
      part: g.part,
      topic: g.topic,
      focus: g.focus,
      difficulty: g.difficulty,
      evidence: g.evidence,
      evidencePage: g.evidencePage,
      intro: g.intro,
      figure:
        g.figureKind === "none"
          ? null
          : {
              kind: g.figureKind,
              directed: g.figureDirected,
              binary: g.figureBinary,
              weighted: g.figureWeighted,
              nodes: g.figureNodes,
              edges: g.figureEdges,
              caption: g.figureCaption,
            },
      code: g.codeSource.trim() ? { language: g.codeLanguage, source: g.codeSource } : null,
      // Half a table or half a recurrence is passed on as is, so the item schema rejects it
      // instead of the student reading "아래 표에서" with no table under it.
      table:
        g.tableHeader.length || g.tableRows.length || g.tableCaption.trim()
          ? { caption: g.tableCaption, header: g.tableHeader, rows: g.tableRows }
          : null,
      items: g.items.map((i) => ({
        label: i.label,
        prompt: i.prompt,
        stem: i.stem,
        format: i.format,
        options: i.options,
        variable: i.variable,
        compute:
          i.computeAlgo === "none"
            ? null
            : {
                algo: i.computeAlgo,
                source: i.computeSource,
                target: i.computeTarget,
                lexicographic: i.computeLexicographic,
              },
        recurrence:
          i.recurrenceCoefficients.length || i.recurrenceInitial.length
            ? { coefficients: i.recurrenceCoefficients, initial: i.recurrenceInitial }
            : null,
        steps: i.steps,
        answer: i.answer,
        explanation: i.explanation,
        trap: i.trap,
      })),
    })),
  };
}

/** The wire form of a nested draft, for tests and fixtures. */
export function draftToWire(draft: PaperDraftT): PaperDraftWireT {
  return {
    rejected: draft.rejected,
    reason: draft.reason,
    title: draft.title,
    groups: draft.groups.map((g) => ({
      no: g.no,
      points: g.points,
      part: g.part,
      topic: g.topic,
      focus: g.focus,
      difficulty: g.difficulty,
      evidence: g.evidence,
      evidencePage: g.evidencePage,
      intro: g.intro,
      figureKind: g.figure?.kind ?? "none",
      figureDirected: g.figure?.directed ?? false,
      figureBinary: g.figure?.binary ?? false,
      figureWeighted: g.figure?.weighted ?? false,
      figureNodes: g.figure?.nodes ?? [],
      figureEdges: g.figure?.edges ?? [],
      figureCaption: g.figure?.caption ?? "",
      codeLanguage: g.code?.language ?? "",
      codeSource: g.code?.source ?? "",
      tableCaption: g.table?.caption ?? "",
      tableHeader: g.table?.header ?? [],
      tableRows: g.table?.rows ?? [],
      items: g.items.map((i) => ({
        label: i.label,
        prompt: i.prompt,
        stem: i.stem,
        format: i.format,
        options: i.options,
        variable: i.variable,
        computeAlgo: i.compute?.algo ?? "none",
        computeSource: i.compute?.source ?? "",
        computeTarget: i.compute?.target ?? "",
        computeLexicographic: i.compute?.lexicographic ?? false,
        recurrenceCoefficients: i.recurrence?.coefficients ?? [],
        recurrenceInitial: i.recurrence?.initial ?? [],
        steps: i.steps,
        answer: i.answer,
        explanation: i.explanation,
        trap: i.trap,
      })),
    })),
  };
}

export interface DroppedDraftItem {
  group: number;
  label: string | null;
  reason: string;
}

/** Converts the model's figure to the stored figure; null when it is not a valid drawing. */
export function toFigure(draft: DraftFigureT): ExamFigureT | null {
  const nodes = [...new Set(draft.nodes.map((id) => id.trim()))];
  if (draft.kind === "graph") {
    const parsed = ExamFigure.safeParse({
      kind: "graph",
      directed: draft.directed,
      nodes: nodes.map((id) => ({ id })),
      edges: draft.edges.map((e) => ({
        from: e.from.trim(),
        to: e.to.trim(),
        ...(draft.weighted ? { weight: e.weight } : {}),
      })),
      ...(draft.caption ? { caption: draft.caption } : {}),
    });
    return parsed.success ? parsed.data : null;
  }

  // Tree: the root is the one node nobody points to.
  const childIds = new Set(draft.edges.map((e) => e.to.trim()));
  const roots = nodes.filter((id) => !childIds.has(id));
  if (roots.length !== 1) return null;
  const children: Record<string, (string | null)[]> = {};
  for (const edge of draft.edges) {
    const from = edge.from.trim();
    const to = edge.to.trim();
    children[from] ??= [];
    const kids = children[from];
    if (draft.binary && edge.side !== "none") {
      const slot = edge.side === "left" ? 0 : 1;
      while (kids.length <= slot) kids.push(null);
      if (kids[slot] !== null) return null;
      kids[slot] = to;
    } else {
      kids.push(to);
    }
  }
  // A binary node with only a left child keeps a one-slot list; trailing nulls carry nothing.
  for (const [id, kids] of Object.entries(children)) {
    while (kids.length && kids[kids.length - 1] === null) kids.pop();
    if (!kids.length) delete children[id];
  }
  const parsed = ExamFigure.safeParse({
    kind: "tree",
    root: roots[0],
    children,
    binary: draft.binary,
    ...(draft.caption ? { caption: draft.caption } : {}),
  });
  if (!parsed.success) return null;
  // Every listed node must hang off the root.
  const reached = new Set([roots[0], ...draft.edges.map((e) => e.to.trim())]);
  return nodes.every((id) => reached.has(id)) ? parsed.data : null;
}

/**
 * Flattens a draft into QuizQuestions, keeping only blanks whose answer the server could
 * confirm or at least parse in its own format. Ids start at `firstId`.
 */
export function draftToQuestions(
  draft: PaperDraftT,
  options: {
    firstId?: number;
    minutes?: number;
    scope?: string;
    /** Keep each group's weak/new tag; only meaningful when weak spots were given. */
    focus?: boolean;
  } = {},
): { questions: QuizQuestionT[]; dropped: DroppedDraftItem[] } {
  const questions: QuizQuestionT[] = [];
  const dropped: DroppedDraftItem[] = [];
  let id = options.firstId ?? 1;
  const groups = [...draft.groups].sort((a, b) => a.no - b.no).map(withNotation);

  groups.forEach((group, groupIndex) => {
    const no = groupIndex + 1;
    const figure = group.figure ? toFigure(group.figure) : undefined;
    if (figure === null) {
      for (const item of group.items)
        dropped.push({
          group: no,
          label: item.label || null,
          reason: "그림 데이터가 올바르지 않음",
        });
      return;
    }
    const itemPoints = Math.round((group.points / group.items.length) * 100) / 100;
    for (const item of group.items) {
      const reject = (reason: string) =>
        dropped.push({ group: no, label: item.label || null, reason });
      // New papers must name the endpoints a walk depends on: without them the solver would
      // start from the first node and grade a different question. Checked here, not in the
      // stored schema, so papers saved before this rule still open and grade.
      // Two options is a coin toss, not an exam question; O/X has its own format.
      if (item.format === "select" && item.options.length < 3) {
        reject("고르는 보기가 3개보다 적음");
        continue;
      }
      if (item.compute && NEEDS_SOURCE.has(item.compute.algo) && !item.compute.source.trim()) {
        reject("출발 정점이 빠짐");
        continue;
      }
      if (item.compute && NEEDS_TARGET.has(item.compute.algo) && !item.compute.target.trim()) {
        reject("도착 정점이 빠짐");
        continue;
      }
      if (
        item.compute &&
        group.figure?.kind === "graph" &&
        [item.compute.source, item.compute.target].some(
          (node) => node.trim() && !group.figure!.nodes.includes(node.trim()),
        )
      ) {
        reject("출발·도착 정점이 그림에 없음");
        continue;
      }
      const parsedItem = PaperItem.safeParse({
        group: {
          no,
          points: group.points,
          ...(group.part ? { part: group.part } : {}),
          intro: group.intro,
          ...(options.focus ? { focus: group.focus } : {}),
          ...(figure ? { figure } : {}),
          ...(group.code ? { code: group.code } : {}),
          ...(group.table
            ? {
                table: {
                  ...(group.table.caption ? { caption: group.table.caption } : {}),
                  header: group.table.header,
                  rows: group.table.rows,
                },
              }
            : {}),
        },
        ...(item.label ? { label: item.label } : {}),
        prompt: item.prompt,
        format: item.format,
        ...(item.options.length ? { options: item.options } : {}),
        ...(item.variable !== "none" ? { variable: item.variable } : {}),
        ...(FORMAT_HINT[item.format] ? { inputHint: FORMAT_HINT[item.format] } : {}),
        points: itemPoints,
        ...(item.compute
          ? {
              compute: {
                algo: item.compute.algo,
                ...(item.compute.source ? { source: item.compute.source } : {}),
                ...(item.compute.target ? { target: item.compute.target } : {}),
                ...(item.compute.lexicographic ? { ties: "lexicographic" as const } : {}),
              },
            }
          : {}),
        ...(item.recurrence ? { recurrence: item.recurrence } : {}),
        steps: item.steps,
      });
      if (!parsedItem.success) {
        reject("문항 형식 정보가 올바르지 않음");
        continue;
      }
      let paper: PaperItemT = parsedItem.data;
      // A tie rule the student never reads cannot decide the answer.
      if (paper.compute?.ties && !statesTieRule(`${group.intro} ${item.prompt} ${item.stem}`))
        paper = { ...paper, compute: { ...paper.compute, ties: undefined } };
      const verdict = checkItemAnswer(paper, item.answer);
      if (verdict) {
        reject(verdict);
        continue;
      }
      const question = QuizQuestion.safeParse({
        id,
        kind: "short-answer",
        difficulty: group.difficulty,
        topic: group.topic,
        stem: item.stem,
        choices: null,
        answer: item.answer.trim(),
        explanation: item.explanation,
        evidence: group.evidence,
        evidencePage: group.evidencePage > 0 ? group.evidencePage : null,
        trapAnalysis: item.trap.trim() ? item.trap : null,
        paper,
      });
      if (!question.success) {
        reject("문항 저장 형식에 맞지 않음");
        continue;
      }
      questions.push(question.data);
      id++;
    }
  });

  if (questions.length) {
    const groupsKept = new Map(questions.map((q) => [q.paper!.group.no, q.paper!.group.points]));
    const header: PaperHeaderT = {
      title: draft.title,
      ...(options.scope ? { scope: options.scope.slice(0, 200) } : {}),
      ...(options.minutes ? { minutes: options.minutes } : {}),
      totalPoints: [...groupsKept.values()].reduce((sum, p) => sum + p, 0),
    };
    questions[0] = { ...questions[0], paper: { ...questions[0].paper!, header } };
  }
  return { questions, dropped };
}

/**
 * Server-side answer check for a freshly generated blank. Returns why the blank is dropped,
 * or null when the answer stands.
 */
export function checkItemAnswer(paper: PaperItemT, answer: string): string | null {
  // The key must be readable in its own answer format, or no student answer can match it.
  if (!gradePaperAnswer(paper, answer, answer).correct) return "정답이 답 형식으로 읽히지 않음";
  if (paper.format === "select" && !paper.options?.some((o) => sameOption(o, answer)))
    return "정답이 보기 안에 없음";
  if (paper.format === "expression" && !paper.recurrence && /[=]/u.test(answer))
    return "식 정답에 등호가 들어감";
  const check = checkPaperAnswer(paper, answer);
  if (check.status === "failed")
    return check.reason === "figure cannot answer this"
      ? "그림으로 답이 하나로 정해지지 않음"
      : "닫힌 식이 점화식과 맞지 않음";
  if (check.status === "computed" && !check.agreed) return "서버 계산과 정답이 다름";
  return null;
}

const sameOption = (a: string, b: string) =>
  a.normalize("NFKC").replace(/\s+/gu, "") === b.normalize("NFKC").replace(/\s+/gu, "");

/** The question text tells the student how ties are broken (사전적 순서, 알파벳 순서, ...). */
export const statesTieRule = (text: string) =>
  /사전\s*(?:식|적)|알파벳\s*순|번호가?\s*(?:작은|낮은)|이름\s*순/u.test(text);

/**
 * Renders plain "H2O" and "10^16" in the text students read. Options and answers stay as typed
 * because graders compare them, and evidence stays a verbatim excerpt.
 */
function withNotation(group: DraftGroupT): DraftGroupT {
  const keep = new Set(group.figure?.nodes ?? []);
  const wrap = (text: string) => wrapNotation(text, keep);
  return {
    ...group,
    intro: wrap(group.intro),
    items: group.items.map((item) => ({
      ...item,
      prompt: wrap(item.prompt),
      stem: wrap(item.stem),
      steps: item.steps.map(wrap),
      explanation: wrap(item.explanation),
      trap: wrap(item.trap),
    })),
  };
}
