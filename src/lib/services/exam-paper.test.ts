import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateMock } = vi.hoisted(() => ({ generateMock: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/claude", async (original) => ({
  ...(await original<typeof import("@/lib/claude")>()),
  generate: generateMock,
}));

import { draftToWire, type PaperDraftT } from "@/lib/exam-paper/draft";
import {
  answerShownInQuestion,
  buildExamPaperContext,
  computeEndpointsShown,
  generateExamPaper,
  groupItemPoints,
  isSchemaRefusal,
  parseDraftText,
  targetGroupCount,
} from "./exam-paper";

const SOURCE =
  "함수 f: A→B가 단사이면 서로 다른 원소는 서로 다른 값으로 간다. 전사이면 공역의 모든 원소가 치역에 있다. " +
  "다익스트라 알고리즘은 시작 정점에서 가장 가까운 정점부터 확정한다. 이항 계수 C(5,2)는 10이다.";

const usage = { inputTokens: 1000, outputTokens: 500, cacheReadTokens: 0, cacheCreationTokens: 0 };

const draft: PaperDraftT = {
  rejected: false,
  reason: "",
  title: "이산수학 연습 시험지",
  groups: [
    {
      no: 1,
      points: 40,
      part: "Ⅰ. 함수",
      topic: "단사·전사",
      focus: "new",
      difficulty: "보통",
      evidence: "전사이면 공역의 모든 원소가 치역에 있다.",
      evidencePage: 0,
      intro: "각 함수가 어떤 함수인지 고르시오.",
      figure: null,
      code: null,
      table: null,
      items: [
        {
          label: "(1)",
          prompt: "f: Z→Z, f(x) = x + 1",
          stem: "정수에서 정수로 가는 함수 f(x) = x + 1은 어떤 함수인지 고르시오.",
          format: "select",
          options: ["단사 함수만", "전사 함수만", "전단사 함수", "둘 다 아님"],
          variable: "none",
          compute: null,
          recurrence: null,
          steps: ["x+1=y+1이면 x=y라 단사", "모든 y는 x=y-1에서 나와 전사"],
          answer: "전단사 함수",
          explanation: "단사이면서 전사라 전단사다. 정수 전체에서 1을 빼도 정수다.",
          trap: "",
        },
        {
          label: "(2)",
          prompt: "C(5,2)",
          stem: "이항 계수 C(5,2)의 값을 구하시오.",
          format: "number",
          options: [],
          variable: "none",
          compute: null,
          recurrence: null,
          steps: ["5·4/2 = 10"],
          answer: "10",
          explanation: "5개 중 2개를 고르는 경우의 수는 5·4/2 = 10이다.",
          trap: "순서를 세서 20으로 적는 실수",
        },
      ],
    },
    {
      no: 2,
      points: 60,
      part: "Ⅱ. 그래프",
      topic: "다익스트라",
      focus: "new",
      difficulty: "보통",
      evidence: "다익스트라 알고리즘은 시작 정점에서 가장 가까운 정점부터 확정한다.",
      evidencePage: 0,
      intro: "다음 그래프에서 a부터 다익스트라 알고리즘을 적용하시오.",
      figure: {
        kind: "graph",
        directed: false,
        binary: false,
        weighted: true,
        nodes: ["a", "b", "c"],
        edges: [
          { from: "a", to: "b", weight: 1, side: "none" },
          { from: "b", to: "c", weight: 2, side: "none" },
          { from: "a", to: "c", weight: 5, side: "none" },
        ],
        caption: "",
      },
      code: null,
      table: null,
      items: [
        {
          label: "(1)",
          prompt: "a에서 c까지의 최단 거리",
          stem: "그림의 그래프에서 a에서 c까지의 최단 거리를 구하시오.",
          format: "number",
          options: [],
          variable: "none",
          compute: { algo: "dijkstra-distance", source: "a", target: "c", lexicographic: false },
          recurrence: null,
          steps: ["a-b 1", "b-c 2를 더해 3, 직행 5보다 짧다"],
          answer: "3",
          explanation: "a-b-c가 1+2 = 3으로 직행 5보다 짧다.",
          trap: "",
        },
      ],
    },
  ],
};

function resolveReply(answers: { id: number; answer: string | null }[]) {
  return {
    text: JSON.stringify({ answers: answers.map((a) => ({ ...a, reason: "" })) }),
    usage,
    modelId: "gemini-3.5-flash-lite",
  };
}

describe("generateExamPaper", () => {
  beforeEach(() => generateMock.mockReset());

  it("asks for about 2.5 blanks per group", () => {
    expect(targetGroupCount(10)).toBe(4);
    expect(targetGroupCount(2)).toBe(2);
    expect(targetGroupCount(50)).toBe(10);
  });

  it("re-solves only unchecked blanks and keeps the ones that agree", async () => {
    generateMock
      .mockResolvedValueOnce({
        text: JSON.stringify(draftToWire(draft)),
        usage,
        modelId: "claude-haiku-5-5",
      })
      .mockImplementationOnce(async (input: { userInput: string; tool: string }) => {
        expect(input.tool).toBe("quiz-resolve");
        const { items } = JSON.parse(input.userInput) as { items: { id: number }[] };
        // The computed Dijkstra blank is not sent; the keys never are.
        expect(items.map((i) => i.id)).toEqual([1, 2]);
        expect(input.userInput).not.toContain('전단사 함수","explanation');
        return resolveReply([
          { id: 1, answer: "전단사 함수" },
          { id: 2, answer: "20" },
        ]);
      });

    const result = await generateExamPaper({
      materialText: SOURCE,
      title: "이산수학",
      difficulty: "보통",
      requestedCount: 3,
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.questions.map((q) => q.paper?.prompt)).toEqual([
      "f: Z→Z, f(x) = x + 1",
      "a에서 c까지의 최단 거리",
    ]);
    expect(result.questions.map((q) => q.id)).toEqual([1, 2]);
    expect(result.questions[1].paper?.group.no).toBe(2);
    expect(result.questions[0].paper?.header?.totalPoints).toBe(100);
    expect(result.dropped).toEqual([
      { group: 1, label: "(2)", reason: "다시 풀어 본 답과 정답이 다름" },
    ]);
    expect(result.serverChecked).toBe(1);
    expect(result.resolve).toMatchObject({ checked: 2, disagreed: 1, technicalFailure: false });
    expect(result.costUsd).toBeGreaterThan(0);
  });

  it("drops every unconfirmed blank when the re-solve call fails", async () => {
    generateMock
      .mockResolvedValueOnce({
        text: JSON.stringify(draftToWire(draft)),
        usage,
        modelId: "claude-haiku-5-5",
      })
      .mockRejectedValueOnce(new Error("provider down"));
    const result = await generateExamPaper({
      materialText: SOURCE,
      title: "이산수학",
      difficulty: "보통",
      requestedCount: 3,
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0].paper?.compute?.algo).toBe("dijkstra-distance");
    expect(result.resolve.technicalFailure).toBe(true);
  });

  it("drops a group whose evidence is not in the source", async () => {
    const invented = structuredClone(draft);
    invented.groups[1].evidence = "벨만-포드 알고리즘은 음수 가중치를 처리한다고 자료에 적혀 있다.";
    generateMock
      .mockResolvedValueOnce({
        text: JSON.stringify(draftToWire(invented)),
        usage,
        modelId: "claude-haiku-5-5",
      })
      .mockResolvedValueOnce(
        resolveReply([
          { id: 1, answer: "전단사 함수" },
          { id: 2, answer: "10" },
        ]),
      );
    const result = await generateExamPaper({
      materialText: SOURCE,
      title: "이산수학",
      difficulty: "보통",
      requestedCount: 3,
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.questions).toHaveLength(2);
    expect(result.dropped.map((d) => d.reason)).toEqual(["근거 인용이 자료에 없음"]);
    expect(result.questions[0].paper?.header?.totalPoints).toBe(40);
  });

  it("returns 422 when the model rejects the source", async () => {
    generateMock.mockResolvedValueOnce({
      text: JSON.stringify({ rejected: true, reason: "본문 부족", title: "없음", groups: [] }),
      usage,
      modelId: "claude-haiku-5-5",
    });
    const result = await generateExamPaper({
      materialText: SOURCE,
      title: "이산수학",
      difficulty: "보통",
      requestedCount: 3,
    });
    expect(result).toMatchObject({ ok: false, status: 422 });
  });

  it("retries as plain JSON when the provider refuses the schema itself", async () => {
    const refusal = new Error(
      "The compiled grammar is too large, which would cause performance issues.",
    );
    expect(isSchemaRefusal(refusal)).toBe(true);
    expect(isSchemaRefusal(new Error("provider down"))).toBe(false);
    generateMock
      .mockRejectedValueOnce(refusal)
      .mockImplementationOnce(async (input: { responseSchema?: unknown }) => {
        expect(input.responseSchema).toBeUndefined();
        return { text: JSON.stringify(draftToWire(draft)), usage, modelId: "claude-haiku-5-5" };
      })
      .mockResolvedValueOnce(
        resolveReply([
          { id: 1, answer: "전단사 함수" },
          { id: 2, answer: "10" },
        ]),
      );
    const result = await generateExamPaper({
      materialText: SOURCE,
      title: "이산수학",
      difficulty: "보통",
      requestedCount: 3,
    });
    expect(result.ok && result.questions).toHaveLength(3);
  });

  it("re-solves a recurrence blank against the displayed question", async () => {
    const recurrence = structuredClone(draft);
    recurrence.groups = [
      {
        ...recurrence.groups[0],
        items: [
          {
            ...recurrence.groups[0].items[1],
            prompt: "a₀ = 1이고 매 항이 두 배가 되는 수열의 일반항",
            stem: "a₀ = 1이고 매 항이 앞 항의 두 배인 수열의 일반항을 구하시오.",
            format: "expression",
            variable: "n",
            recurrence: { coefficients: [3], initial: [{ n: 0, value: 1 }] },
            answer: "3^n",
          },
        ],
      },
    ];
    generateMock
      .mockResolvedValueOnce({
        text: JSON.stringify(draftToWire(recurrence)),
        usage,
        modelId: "claude-haiku-5-5",
      })
      .mockImplementationOnce(async (input: { userInput: string }) => {
        const { items } = JSON.parse(input.userInput) as { items: { id: number }[] };
        expect(items.map((i) => i.id)).toEqual([1]);
        return resolveReply([{ id: 1, answer: "2^n" }]);
      });
    const result = await generateExamPaper({
      materialText: SOURCE,
      title: "이산수학",
      difficulty: "보통",
      requestedCount: 3,
    });
    // The hidden coefficients agree with the key; the question the student reads does not.
    expect(result).toMatchObject({ ok: false, status: 422 });
    if (!result.ok) expect(result.costUsd).toBeGreaterThan(result.generation?.costUsd ?? 0);
  });

  it("keeps no more blanks than asked for", async () => {
    generateMock
      .mockResolvedValueOnce({
        text: JSON.stringify(draftToWire(draft)),
        usage,
        modelId: "claude-haiku-5-5",
      })
      .mockResolvedValueOnce(resolveReply([{ id: 1, answer: "전단사 함수" }]));
    const result = await generateExamPaper({
      materialText: SOURCE,
      title: "이산수학",
      difficulty: "보통",
      requestedCount: 1,
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.questions).toHaveLength(1);
    // Spares go through the second solver too, and the cap applies to what survives it.
    expect(result.dropped.map((d) => d.reason)).toEqual([
      "다시 풀기 응답에서 빠짐",
      "요청한 개수를 넘음",
    ]);
    expect(result.questions[0].paper?.label).toBe("(1)");
    expect(result.questions[0].paper?.points).toBe(40);
    expect(result.questions[0].paper?.header?.totalPoints).toBe(40);
  });
});

describe("exam paper checks", () => {
  const blank = (intro: string, prompt: string, answer: string, format = "number") =>
    ({
      id: 1,
      kind: "short-answer",
      difficulty: "보통",
      topic: "t",
      focus: "new",
      stem: "x",
      choices: null,
      answer,
      explanation: "",
      paper: { group: { no: 1, points: 10, intro }, prompt, format },
    }) as unknown as Parameters<typeof answerShownInQuestion>[0];

  it("finds a key the question text already states", () => {
    expect(answerShownInQuestion(blank("x=3을 대입하면 x² = 9.", "x²의 값", "9"))).toBe(true);
    expect(answerShownInQuestion(blank("답은 12이다.", "합", "12"))).toBe(true);
    expect(answerShownInQuestion(blank("x = 2일 때 f(x)를 구하시오.", "f(2)", "2"))).toBe(false);
    expect(answerShownInQuestion(blank("x = 2이면 y = 5", "y", "5", "select"))).toBe(false);
    expect(answerShownInQuestion(blank("x = 1.5일 때", "x의 정수 부분", "1"))).toBe(false);
    expect(answerShownInQuestion(blank("\\(x^2 = 9\\)이다.", "x²의 값", "9"))).toBe(true);
    expect(answerShownInQuestion(blank("정답은 O이다.", "참인가", "O", "ox"))).toBe(true);
    expect(answerShownInQuestion(blank("\\(x^2 = 9\\)", "x²의 값을 구하시오.", "9"))).toBe(true);
    expect(answerShownInQuestion(blank("최단 거리의 정답은", "9이다. 구하시오.", "9"))).toBe(true);
    const select = (prompt: string) =>
      ({
        ...blank("", prompt, "visited", "select"),
        paper: {
          ...blank("", prompt, "visited", "select").paper!,
          options: ["visited", "have visited", "visit"],
        },
      }) as ReturnType<typeof blank>;
    expect(
      answerShownInQuestion(select("I visited Busan last summer. 알맞은 형태를 고르시오.")),
    ).toBe(true);
    expect(answerShownInQuestion(select("I ___ Busan last summer. 알맞은 형태를 고르시오."))).toBe(
      false,
    );
    // A rival in another field does not excuse the example sentence in the prompt.
    const rivalInIntro = select("I visited Busan last summer. Last summer I ___ Busan.");
    (rivalInIntro.paper!.group as { intro?: string }).intro = "have visited는 현재완료 형태다.";
    expect(answerShownInQuestion(rivalInIntro)).toBe(true);
    const words = blank("", "The area and perimeter ___ equal.", "are", "select");
    words.paper = { ...words.paper!, options: ["are", "is", "am", "be"] };
    expect(answerShownInQuestion(words)).toBe(false);
    expect(answerShownInQuestion(blank("최단 거리의 정답은", "`9`이다. 구하시오.", "9"))).toBe(
      true,
    );
    const captioned = blank("다음 그래프에서", "a에서 c까지의 최단 거리", "3");
    (captioned.paper as { figure?: unknown }).figure = {
      kind: "graph",
      nodes: [{ id: "a" }, { id: "c" }],
      edges: [{ from: "a", to: "c", weight: 3 }],
      caption: "최단 거리 정답은 3이다.",
    };
    expect(answerShownInQuestion(captioned)).toBe(true);
    // A sibling blank of the same group states the key.
    expect(answerShownInQuestion(blank("", "7×6의 값", "42"), ["7×6=42이다. 6×7은?"])).toBe(true);
    // The notation pass rewrites 1e15; the key is still shown.
    expect(answerShownInQuestion(blank("\\(N_D = 1 \\times 10^{15}\\)", "N_D의 값", "1e15"))).toBe(
      true,
    );
  });

  it("requires the start and end nodes in the question text", () => {
    const q = blank("다음 그래프에서", "정점 a에서 e까지의 최단 거리", "10");
    const withCompute = (source: string, target: string) =>
      ({
        ...q,
        paper: { ...q.paper!, compute: { algo: "dijkstra-distance", source, target } },
      }) as typeof q;
    expect(computeEndpointsShown(withCompute("a", "e"))).toBe(true);
    expect(computeEndpointsShown(withCompute("b", "e"))).toBe(false);
    // Both named, but in swapped roles: the key would answer e→a, not a→e.
    expect(computeEndpointsShown(withCompute("e", "a"))).toBe(false);
    // An example in the shared intro must not stand in for the sub-question's own endpoints.
    const example = blank(
      "예시로 a에서 c까지의 경로를 살펴보았다.",
      "b에서 c까지의 최단 거리",
      "9",
    );
    const exampleAC = {
      ...example,
      paper: {
        ...example.paper!,
        compute: { algo: "dijkstra-distance", source: "a", target: "c" },
      },
    } as typeof example;
    expect(computeEndpointsShown(exampleAC)).toBe(false);
    const shared = blank("정점 a에서 출발한다.", "정점이 확정되는 순서", "a-b-c");
    expect(
      computeEndpointsShown({
        ...shared,
        paper: { ...shared.paper!, compute: { algo: "dijkstra-order", source: "a" } },
      } as typeof shared),
    ).toBe(true);
    const english = blank("Graph G.", "shortest distance from vertex a to e", "10");
    expect(
      computeEndpointsShown({
        ...english,
        paper: {
          ...english.paper!,
          compute: { algo: "dijkstra-distance", source: "a", target: "e" },
        },
      } as typeof english),
    ).toBe(true);
  });

  it("splits group points over the blanks that survived", () => {
    const qs = [1, 1, 1, 2].map(
      (no) => ({ paper: { group: { no, points: no === 1 ? 100 : 7 } } }) as never,
    );
    expect(groupItemPoints(qs)).toEqual([33.34, 33.33, 33.33, 7]);
  });
});

describe("parseDraftText", () => {
  it("keeps the complete groups of a reply cut off by the output cap", () => {
    const text = JSON.stringify(draftToWire(draft));
    const cut = text.slice(0, text.lastIndexOf('"intro"') + 20);
    const parsed = parseDraftText(cut);
    expect(parsed.groups).toHaveLength(1);
    expect(parsed.groups[0].no).toBe(1);
    expect(() => parseDraftText(text.slice(0, 200))).toThrow();
  });
});

describe("generation modes", () => {
  const base = {
    materialText: SOURCE,
    title: "이산수학",
    difficulty: "보통" as const,
    requestedCount: 10,
  };
  const weakSpots = [
    {
      topic: "점화식",
      misses: 3,
      answered: 4,
      samples: [{ question: "일반항을 구하시오", answer: "3^n", submitted: "2^n" }],
    },
  ];

  it("lists weak spots and the 6:4 mix by default", () => {
    const context = buildExamPaperContext({ ...base, weakSpots });
    expect(context).toContain("4번 중 3번 틀림");
    expect(context).toContain("학생 답 <user_metadata>2^n</user_metadata>");
    expect(context).toContain("약 60%");
  });

  it("aims every group at weak spots in weak mode", () => {
    expect(buildExamPaperContext({ ...base, weakSpots, mode: "weak" })).toContain("약점 보강");
  });

  it("falls back to new types without any miss", () => {
    const context = buildExamPaperContext({ ...base, mode: "weak", weakSpots: [] });
    expect(context).toContain("출제 방식: 새 유형");
    expect(context).not.toContain("자주 틀린 개념");
  });
});
