import { describe, expect, it } from "vitest";
import {
  type DraftFigureT,
  type DraftGroupT,
  draftFromWire,
  draftToQuestions,
  draftToWire,
  type PaperDraftT,
  toFigure,
} from "./draft";

const graph: DraftFigureT = {
  kind: "graph",
  directed: false,
  binary: false,
  weighted: true,
  nodes: ["a", "b", "c", "d"],
  edges: [
    { from: "a", to: "b", weight: 1, side: "none" },
    { from: "a", to: "c", weight: 4, side: "none" },
    { from: "b", to: "c", weight: 2, side: "none" },
    { from: "c", to: "d", weight: 1, side: "none" },
  ],
  caption: "",
};

type DraftItemT = DraftGroupT["items"][number];

const item = (overrides: Partial<DraftItemT>): DraftItemT => ({
  label: "(1)",
  prompt: "a에서 d까지의 최단 거리",
  stem: "그림의 그래프에서 a에서 d까지의 최단 거리를 구하시오.",
  format: "number",
  options: [],
  variable: "none",
  compute: { algo: "dijkstra-distance", source: "a", target: "d", lexicographic: false },
  recurrence: null,
  steps: ["a-b 1, b-c 2로 c까지 3", "c-d 1을 더해 4"],
  answer: "4",
  explanation: "a-b-c-d가 1+2+1 = 4로 가장 짧다. a-c 직행은 4라 더 길다.",
  trap: "a-c 직행 4에 1을 더해 5로 적는 실수",
  ...overrides,
});

const group = (overrides: Partial<DraftGroupT>): DraftGroupT => ({
  no: 1,
  points: 20,
  part: "",
  topic: "다익스트라",
  focus: "new",
  difficulty: "보통",
  evidence: "다익스트라 알고리즘은 시작 정점에서 가장 가까운 정점부터 확정한다.",
  evidencePage: 0,
  intro: "다음 그래프에 대하여 물음에 답하시오.",
  figure: graph,
  code: null,
  table: null,
  items: [item({})],
  ...overrides,
});

const paper = (groups: DraftGroupT[]): PaperDraftT => ({
  rejected: false,
  reason: "",
  title: "그래프 연습 시험지",
  groups,
});

describe("toFigure", () => {
  it("builds a binary tree from parent links and sides", () => {
    const tree = toFigure({
      kind: "tree",
      directed: false,
      binary: true,
      weighted: false,
      nodes: ["A", "B", "C", "D"],
      edges: [
        { from: "A", to: "B", weight: 0, side: "left" },
        { from: "A", to: "C", weight: 0, side: "right" },
        { from: "B", to: "D", weight: 0, side: "right" },
      ],
      caption: "",
    });
    expect(tree).toEqual({
      kind: "tree",
      root: "A",
      binary: true,
      children: { A: ["B", "C"], B: [null, "D"] },
    });
  });

  it("rejects a tree without a single root or with a stray node", () => {
    const base = {
      kind: "tree" as const,
      directed: false,
      binary: false,
      weighted: false,
      caption: "",
    };
    expect(
      toFigure({
        ...base,
        nodes: ["A", "B", "C"],
        edges: [{ from: "A", to: "B", weight: 0, side: "none" }],
      }),
    ).toBeNull();
    expect(
      toFigure({
        ...base,
        nodes: ["A", "B"],
        edges: [
          { from: "A", to: "B", weight: 0, side: "none" },
          { from: "B", to: "A", weight: 0, side: "none" },
        ],
      }),
    ).toBeNull();
  });
});

describe("walk endpoints", () => {
  it("drops new walks that miss an endpoint or name a node not in the figure", () => {
    const reasons = (compute: DraftItemT["compute"]) =>
      draftToQuestions(paper([group({ items: [item({ compute })] })])).dropped.map((d) => d.reason);
    const base = { algo: "dijkstra-distance" as const, lexicographic: false };
    expect(reasons({ ...base, source: "", target: "d" })).toEqual(["출발 정점이 빠짐"]);
    expect(reasons({ ...base, source: "a", target: "" })).toEqual(["도착 정점이 빠짐"]);
    expect(reasons({ ...base, source: "z", target: "d" })).toEqual([
      "출발·도착 정점이 그림에 없음",
    ]);
    expect(reasons({ ...base, source: "a", target: "d" })).toEqual([]);
  });
});

describe("draftFromWire", () => {
  it("passes half a table or recurrence on, so the item is rejected rather than shown bare", () => {
    const wire = draftToWire(paper([group({})]));
    wire.groups[0].tableRows = [["1", "2"]];
    wire.groups[0].items[0].recurrenceCoefficients = [1, 2];
    const nested = draftFromWire(wire);
    expect(nested.groups[0].table).toMatchObject({ header: [], rows: [["1", "2"]] });
    expect(nested.groups[0].items[0].recurrence).toMatchObject({ initial: [] });
    expect(draftToQuestions(nested).questions).toHaveLength(0);
  });
});

describe("draftToQuestions", () => {
  it("keeps a blank the server can confirm and builds the header", () => {
    const { questions, dropped } = draftToQuestions(paper([group({})]));
    expect(dropped).toEqual([]);
    expect(questions).toHaveLength(1);
    expect(questions[0].paper?.header).toMatchObject({
      title: "그래프 연습 시험지",
      totalPoints: 20,
    });
    expect(questions[0].paper?.steps).toHaveLength(2);
    expect(questions[0].trapAnalysis).toContain("직행");
  });

  it("drops a blank whose answer disagrees with the server", () => {
    const { questions, dropped } = draftToQuestions(
      paper([group({ items: [item({ answer: "5" })] })]),
    );
    expect(questions).toHaveLength(0);
    expect(dropped[0].reason).toBe("서버 계산과 정답이 다름");
  });

  it("drops a tie-rule claim the question text never states when the tie matters", () => {
    const square: DraftFigureT = {
      ...graph,
      edges: [
        { from: "a", to: "b", weight: 1, side: "none" },
        { from: "a", to: "c", weight: 1, side: "none" },
        { from: "b", to: "d", weight: 1, side: "none" },
        { from: "c", to: "d", weight: 1, side: "none" },
      ],
    };
    const order = item({
      prompt: "점이 확정되는 순서",
      stem: "그림의 그래프에서 a부터 다익스트라로 점이 확정되는 순서를 구하시오.",
      format: "sequence",
      compute: { algo: "dijkstra-order", source: "a", target: "", lexicographic: true },
      answer: "a-b-c-d",
    });
    const unstated = draftToQuestions(paper([group({ figure: square, items: [order] })]));
    expect(unstated.questions).toHaveLength(0);
    expect(unstated.dropped[0].reason).toBe("그림으로 답이 하나로 정해지지 않음");

    const stated = draftToQuestions(
      paper([
        group({
          figure: square,
          intro: "다음 그래프에서 거리가 같으면 사전적 순서로 정점을 고른다.",
          items: [order],
        }),
      ]),
    );
    expect(stated.questions).toHaveLength(1);
  });

  it("drops a select answer outside its options and an unreadable figure", () => {
    const select = item({
      prompt: "이 그래프의 종류",
      stem: "그림의 그래프가 어떤 그래프인지 고르시오.",
      format: "select",
      options: ["트리", "완전 그래프", "평면 그래프"],
      compute: null,
      answer: "이분 그래프",
    });
    expect(draftToQuestions(paper([group({ items: [select] })])).dropped[0].reason).toBe(
      "정답이 보기 안에 없음",
    );
    const coin = { ...select, options: ["for", "since"], answer: "since" };
    expect(draftToQuestions(paper([group({ items: [coin] })])).dropped[0].reason).toBe(
      "고르는 보기가 3개보다 적음",
    );
    const broken: DraftFigureT = {
      ...graph,
      edges: [{ from: "a", to: "z", weight: 1, side: "none" }],
    };
    expect(draftToQuestions(paper([group({ figure: broken })])).dropped[0].reason).toBe(
      "그림 데이터가 올바르지 않음",
    );
  });

  it("checks recurrence answers and rejects equations as keys", () => {
    const recurrence = (answer: string) =>
      group({
        figure: null,
        topic: "점화식",
        focus: "new",
        items: [
          item({
            prompt: "일반항 aₙ",
            stem: "aₙ = 5aₙ₋₁ − 6aₙ₋₂, a₀ = 2, a₁ = 5의 일반항을 구하시오.",
            format: "expression",
            variable: "n",
            compute: null,
            recurrence: {
              coefficients: [5, -6],
              initial: [
                { n: 0, value: 2 },
                { n: 1, value: 5 },
              ],
            },
            answer,
          }),
        ],
      });
    expect(draftToQuestions(paper([recurrence("2^n + 3^n")])).questions).toHaveLength(1);
    expect(draftToQuestions(paper([recurrence("2^n + 2*3^n")])).dropped[0].reason).toBe(
      "닫힌 식이 점화식과 맞지 않음",
    );
  });
});
