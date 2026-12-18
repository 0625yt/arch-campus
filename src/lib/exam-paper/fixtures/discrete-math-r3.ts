import type { QuizQuestionT } from "@/lib/schemas";
import type { GraphFigureT, PaperGroupT, PaperItemT, TreeFigureT } from "../schema";

/**
 * Reference paper from the owner (12/18, "이산수학 기말 핵심 10문제 · 3회차"), transcribed into
 * the exam-paper format. It is the quality target for generated papers and the fixture for the
 * graders, solvers and paper view. Personal details (professor, date, room) are left out.
 * The Dijkstra step table (5-(1)) is not transcribed: table-fill answers come later.
 */

const header: PaperItemT["header"] = {
  title: "이산수학 기말 핵심 10문제 · 3회차",
  scope: "6.1–6.4 함수 · 7.1–7.6 그래프(색칠 제외) · 8.1–8.6 트리 · 9장 점화식(2항, 초기조건 2개)",
  minutes: 50,
  totalPoints: 100,
  instructions: [
    "실제 시험은 풀이 과정이 없으면 0점이니 종이에 풀이도 같이 써 볼 것",
    "순서·경로는 a-c-b-d, 집합은 a, c, 연결선은 ab, ac, bd처럼 적는다 (쉼표나 띄어쓰기도 됨)",
    "식은 2*3^n + (-2)^n처럼 적는다. 곱셈 기호는 생략해도 되고 무한대는 inf",
  ],
};

const FN_KINDS = ["단사 함수만", "전사 함수만", "전단사 함수", "둘 다 아님"];

const diamonds: GraphFigureT = {
  kind: "graph",
  directed: false,
  caption: "G₁",
  nodes: [
    { id: "a", x: 5, y: 50 },
    { id: "b", x: 27, y: 15 },
    { id: "c", x: 27, y: 85 },
    { id: "d", x: 50, y: 50 },
    { id: "e", x: 73, y: 15 },
    { id: "f", x: 73, y: 85 },
    { id: "g", x: 95, y: 50 },
  ],
  edges: [
    { from: "a", to: "b" },
    { from: "a", to: "c" },
    { from: "b", to: "d" },
    { from: "c", to: "d" },
    { from: "d", to: "e" },
    { from: "d", to: "f" },
    { from: "e", to: "g" },
    { from: "f", to: "g" },
  ],
};

const k33: GraphFigureT = {
  kind: "graph",
  directed: false,
  caption: "G₂",
  nodes: [
    { id: "a", x: 15, y: 10 },
    { id: "b", x: 15, y: 50 },
    { id: "c", x: 15, y: 90 },
    { id: "d", x: 85, y: 10 },
    { id: "e", x: 85, y: 50 },
    { id: "f", x: 85, y: 90 },
  ],
  edges: ["a", "b", "c"].flatMap((from) => ["d", "e", "f"].map((to) => ({ from, to }))),
};

const squareDiagonal: GraphFigureT = {
  kind: "graph",
  directed: false,
  caption: "G₃",
  nodes: [
    { id: "a", x: 10, y: 10 },
    { id: "b", x: 90, y: 10 },
    { id: "c", x: 90, y: 90 },
    { id: "d", x: 10, y: 90 },
  ],
  edges: [
    { from: "a", to: "b" },
    { from: "b", to: "c" },
    { from: "c", to: "d" },
    { from: "d", to: "a" },
    { from: "a", to: "c" },
  ],
};

const dijkstraGraph: GraphFigureT = {
  kind: "graph",
  directed: true,
  nodes: [
    { id: "a", x: 5, y: 62 },
    { id: "b", x: 38, y: 15 },
    { id: "c", x: 38, y: 62 },
    { id: "d", x: 70, y: 15 },
    { id: "f", x: 70, y: 62 },
    { id: "e", x: 95, y: 38 },
  ],
  edges: [
    { from: "a", to: "b", weight: 5 },
    { from: "a", to: "c", weight: 2 },
    { from: "a", to: "f", weight: 14 },
    { from: "c", to: "b", weight: 1 },
    { from: "b", to: "d", weight: 7 },
    { from: "c", to: "d", weight: 9 },
    { from: "c", to: "f", weight: 7 },
    { from: "d", to: "e", weight: 3 },
    { from: "f", to: "e", weight: 5 },
  ],
};

const searchGraph: GraphFigureT = {
  kind: "graph",
  directed: false,
  nodes: [
    { id: "a", x: 10, y: 10 },
    { id: "b", x: 50, y: 10 },
    { id: "c", x: 90, y: 10 },
    { id: "d", x: 10, y: 55 },
    { id: "e", x: 50, y: 55 },
    { id: "f", x: 90, y: 55 },
    { id: "g", x: 70, y: 90 },
  ],
  edges: [
    { from: "a", to: "b" },
    { from: "b", to: "c" },
    { from: "a", to: "d" },
    { from: "b", to: "e" },
    { from: "c", to: "f" },
    { from: "d", to: "e" },
    { from: "e", to: "f" },
    { from: "e", to: "g" },
    { from: "f", to: "g" },
  ],
};

const binaryTree: TreeFigureT = {
  kind: "tree",
  root: "A",
  binary: true,
  children: { A: ["B", "C"], B: ["D", "E"], D: ["F", "G"], G: ["H", "I"] },
};

const mstGraph: GraphFigureT = {
  kind: "graph",
  directed: false,
  nodes: [
    { id: "a", x: 5, y: 50 },
    { id: "b", x: 35, y: 10 },
    { id: "c", x: 35, y: 90 },
    { id: "d", x: 70, y: 10 },
    { id: "e", x: 70, y: 90 },
    { id: "f", x: 95, y: 50 },
  ],
  edges: [
    { from: "a", to: "b", weight: 7 },
    { from: "a", to: "c", weight: 3 },
    { from: "b", to: "c", weight: 5 },
    { from: "b", to: "d", weight: 2 },
    { from: "c", to: "d", weight: 6 },
    { from: "c", to: "e", weight: 9 },
    { from: "d", to: "e", weight: 4 },
    { from: "d", to: "f", weight: 8 },
    { from: "e", to: "f", weight: 1 },
  ],
};

type Sub = Omit<PaperItemT, "group" | "header"> & {
  stem: string;
  answer: string;
  explanation: string;
  topic: string;
};

function group(g: PaperGroupT, subs: Sub[]): Array<{ group: PaperGroupT; sub: Sub }> {
  return subs.map((sub) => ({ group: g, sub }));
}

const items = [
  ...group(
    {
      no: 1,
      points: 10,
      part: "Ⅰ. 함수 (6장)",
      intro: "각 함수가 단사 함수만, 전사 함수만, 전단사 함수, 둘 다 아님 중 무엇인지 고르시오.",
    },
    [
      [
        "(1)",
        "f: Z→Z, f(x) = x + 4",
        "전단사 함수",
        "x+4는 서로 다른 x를 다른 값으로 보내고(단사), 모든 정수 y는 x=y−4에서 나온다(전사).",
      ],
      [
        "(2)",
        "f: R→[0, ∞), f(x) = x²",
        "전사 함수만",
        "공역이 [0, ∞)라 모든 값이 나와 전사지만, f(−1)=f(1)이라 단사가 아니다. 공역이 R이면 둘 다 아님이 된다.",
      ],
      [
        "(3)",
        "f: Z→Z, f(x) = 3x",
        "단사 함수만",
        "3x는 서로 다른 정수를 다른 값으로 보내지만, 1처럼 3의 배수가 아닌 정수는 나오지 않아 전사가 아니다.",
      ],
      [
        "(4)",
        "f: {1,2,3}→{a,b,c}, f = {(1,a), (2,a), (3,b)}",
        "둘 다 아님",
        "1과 2가 모두 a로 가서 단사가 아니고, c로 가는 원소가 없어 전사도 아니다.",
      ],
      [
        "(5)",
        "f: R→R, f(x) = x³ − x",
        "전사 함수만",
        "삼차함수라 모든 실수 값이 나와 전사지만, f(0)=f(1)=0이라 단사가 아니다.",
      ],
    ].map(([label, prompt, answer, explanation]) => ({
      label,
      prompt,
      format: "select" as const,
      options: FN_KINDS,
      stem: `${prompt}가 단사 함수만, 전사 함수만, 전단사 함수, 둘 다 아님 중 무엇인지 고르시오.`,
      answer,
      explanation,
      topic: "함수의 단사·전사 판정",
    })),
  ),
  ...group(
    {
      no: 2,
      points: 10,
      intro: "f, g : R→R, f(x) = 2x + 1, g(x) = x² − 3 일 때 다음을 구하시오.",
    },
    [
      {
        label: "(1)",
        prompt: "(g∘f)(2)",
        format: "number" as const,
        answer: "22",
        explanation: "먼저 f(2)=5를 구하고 g(5)=25−3=22. 합성은 오른쪽 함수부터 적용한다.",
      },
      {
        label: "(2)",
        prompt: "(f∘g)(2)",
        format: "number" as const,
        answer: "3",
        explanation:
          "g(2)=4−3=1, f(1)=2·1+1=3. (g∘f)(2)와 값이 달라 합성은 교환법칙이 성립하지 않는다.",
      },
      {
        label: "(3)",
        prompt: "(g∘f)(x)",
        format: "expression" as const,
        variable: "x" as const,
        answer: "(2x+1)^2-3",
        explanation: "g(f(x)) = (2x+1)² − 3 = 4x² + 4x − 2.",
      },
      {
        label: "(4)",
        prompt: "(f∘g)(x)",
        format: "expression" as const,
        variable: "x" as const,
        answer: "2x^2-5",
        explanation: "f(g(x)) = 2(x² − 3) + 1 = 2x² − 5.",
      },
      {
        label: "(5)",
        prompt: "f의 역함수 f⁻¹(x)",
        format: "expression" as const,
        variable: "x" as const,
        answer: "(x-1)/2",
        explanation: "y = 2x + 1을 x에 대해 풀면 x = (y − 1)/2. 변수를 바꿔 f⁻¹(x) = (x − 1)/2.",
      },
      {
        label: "(6)",
        prompt: "⌈−3.7⌉ (올림)",
        format: "number" as const,
        answer: "-3",
        explanation:
          "올림은 그 수 이상인 가장 작은 정수다. −3.7 이상인 가장 작은 정수는 −3이다(−4가 아니다).",
      },
      {
        label: "(7)",
        prompt: "⌊−3.7⌋ (내림)",
        format: "number" as const,
        answer: "-4",
        explanation:
          "내림은 그 수 이하인 가장 큰 정수다. 음수에서는 절댓값이 커지는 쪽인 −4가 된다.",
      },
    ].map((s) => ({
      ...s,
      stem: `f(x) = 2x + 1, g(x) = x² − 3 일 때 ${s.prompt}를 구하시오.`,
      topic: "합성함수·역함수·바닥/천장 함수",
    })),
  ),
  ...group(
    { no: 3, points: 8, part: "Ⅱ. 그래프 (7장)", intro: "다음 값을 구하시오." },
    [
      {
        label: "(1)",
        prompt: "완전 그래프 K₉의 연결선의 개수",
        answer: "36",
        explanation: "Kₙ의 연결선은 n(n−1)/2개. 9·8/2 = 36.",
      },
      {
        label: "(2)",
        prompt: "완전 이분 그래프 K₄,₇의 연결선의 개수",
        answer: "28",
        explanation: "Kₘ,ₙ은 양쪽 정점을 모두 잇는다. 4·7 = 28.",
      },
      {
        label: "(3)",
        prompt: "정점이 8개인 5차 정규 그래프의 연결선의 개수",
        answer: "20",
        explanation: "차수의 합 = 8·5 = 40 = 2×(연결선 수). 그래서 20.",
      },
      {
        label: "(4)",
        prompt: "정점의 차수가 4, 4, 3, 3, 2, 2, 2인 그래프의 연결선의 개수",
        answer: "10",
        explanation: "차수의 합 4+4+3+3+2+2+2 = 20의 절반인 10 (악수 정리).",
      },
      {
        label: "(5)",
        prompt: "모든 정점의 차수의 합이 34인 그래프의 연결선의 개수",
        answer: "17",
        explanation: "차수의 합은 연결선 수의 2배. 34/2 = 17.",
      },
    ].map((s) => ({
      ...s,
      format: "number" as const,
      stem: `${s.prompt}를 구하시오.`,
      topic: "차수의 합과 연결선의 개수",
    })),
  ),
  ...group(
    {
      no: 4,
      points: 10,
      intro:
        "세 그래프 G₁, G₂, G₃에 오일러 경로, 오일러 순회, 해밀턴 순회가 존재하는지 O/X로 답하시오.",
    },
    (
      [
        [
          "G₁",
          diamonds,
          "O",
          "O",
          "X",
          "모든 정점의 차수가 짝수(가운데 d만 4)라 오일러 순회와 경로가 있다. d를 두 번 지나야 하므로 해밀턴 순회는 없다.",
        ],
        [
          "G₂",
          k33,
          "X",
          "X",
          "O",
          "K₃,₃은 여섯 정점 모두 차수 3(홀수)이라 오일러 경로도 순회도 없다. a-d-b-e-c-f-a로 해밀턴 순회가 있다.",
        ],
        [
          "G₃",
          squareDiagonal,
          "O",
          "X",
          "O",
          "대각선 양 끝 a, c만 차수 3(홀수 정점 2개)이라 오일러 경로는 있고 순회는 없다. 사각형 둘레가 해밀턴 순회다.",
        ],
      ] as const
    ).flatMap(([name, figure, path, circuit, hamilton, why]) =>
      (
        [
          ["오일러 경로", "euler-path", path],
          ["오일러 순회", "euler-circuit", circuit],
          ["해밀턴 순회", "hamilton-circuit", hamilton],
        ] as const
      ).map(([what, algo, answer]) => ({
        label: name,
        prompt: `${what}가 존재하는가`,
        figure,
        format: "ox" as const,
        compute: { algo },
        stem: `그래프 ${name}에 ${what}가 존재하는지 O/X로 답하시오.`,
        answer,
        explanation: why,
        topic: what === "해밀턴 순회" ? "해밀턴 순회" : "오일러 경로·순회",
      })),
    ),
  ),
  ...group(
    {
      no: 5,
      points: 14,
      intro:
        "다익스트라 알고리즘을 이용하여 다음 방향 그래프의 정점 a에서 시작하는 최단 경로를 구하시오.",
      figure: dijkstraGraph,
    },
    [
      {
        label: "(2)",
        prompt: "점이 선택되는 순서",
        format: "sequence" as const,
        compute: { algo: "dijkstra-order" as const, source: "a" },
        answer: "a-c-b-f-d-e",
        explanation:
          "a(0) 다음 c(2). c를 거치면 b가 5→3, f가 14→9로 줄어든다. 이어서 b(3), f(9), d(10), e(13).",
      },
      {
        label: "(3)",
        prompt: "정점 a에서 e까지의 최단 경로",
        format: "sequence" as const,
        compute: { algo: "dijkstra-path" as const, source: "a", target: "e" },
        answer: "a-c-b-d-e",
        explanation:
          "e의 최솟값 13은 d(10)+3에서 나왔고, d는 b(3)+7, b는 c(2)+1에서 나왔다. 거꾸로 따라가면 a-c-b-d-e.",
      },
      {
        label: "(4)",
        prompt: "정점 a에서 e까지의 최단 거리",
        format: "number" as const,
        compute: { algo: "dijkstra-distance" as const, source: "a", target: "e" },
        answer: "13",
        explanation: "2 + 1 + 7 + 3 = 13. f를 거치는 a-c-f-e는 2+7+5 = 14라 한 칸 더 길다.",
      },
    ].map((s) => ({
      ...s,
      stem: `그림의 방향 그래프에서 다익스트라 알고리즘으로 a에서 시작할 때 ${s.prompt}를 구하시오.`,
      topic: "다익스트라 최단 경로",
    })),
  ),
  ...group(
    {
      no: 6,
      points: 10,
      intro:
        "다음 그래프에 대하여 정점 a에서 시작하여 사전적 순서로 (a) 깊이 우선 탐색, (b) 너비 우선 탐색을 한 후, 탐색 순서와 그 탐색 결과를 나타내는 부분그래프(사용한 연결선)를 쓰시오.",
      figure: searchGraph,
    },
    [
      {
        label: "(a) 순서",
        prompt: "깊이 우선 탐색 순서",
        format: "sequence" as const,
        compute: { algo: "dfs-order" as const, source: "a", ties: "lexicographic" as const },
        answer: "a-b-c-f-e-d-g",
        explanation:
          "a→b→c→f로 끝까지 내려간 뒤 f의 이웃 중 사전순 첫 미방문 e, e에서 d. d가 막히면 e로 돌아와 g.",
      },
      {
        label: "(a) 연결선",
        prompt: "깊이 우선 탐색 부분그래프의 연결선",
        format: "edges" as const,
        compute: { algo: "dfs-edges" as const, source: "a", ties: "lexicographic" as const },
        answer: "ab, bc, cf, ef, de, eg",
        explanation: "새 정점을 처음 방문할 때 쓴 연결선만 모은다. 정점 7개라 연결선은 6개.",
      },
      {
        label: "(b) 순서",
        prompt: "너비 우선 탐색 순서",
        format: "sequence" as const,
        compute: { algo: "bfs-order" as const, source: "a", ties: "lexicographic" as const },
        answer: "a-b-d-c-e-f-g",
        explanation: "a의 이웃 b, d를 먼저, 그다음 b의 이웃 c, e, 이어서 c의 이웃 f, e의 이웃 g.",
      },
      {
        label: "(b) 연결선",
        prompt: "너비 우선 탐색 부분그래프의 연결선",
        format: "edges" as const,
        compute: { algo: "bfs-edges" as const, source: "a", ties: "lexicographic" as const },
        answer: "ab, ad, bc, be, cf, eg",
        explanation: "큐에 정점을 넣을 때 쓴 연결선. d-e는 e가 이미 들어간 뒤라 쓰지 않는다.",
      },
    ].map((s) => ({
      ...s,
      stem: `그림의 그래프에서 a부터 사전적 순서로 탐색할 때 ${s.prompt}를 쓰시오.`,
      topic: "깊이 우선·너비 우선 탐색",
    })),
  ),
  ...group(
    {
      no: 7,
      points: 10,
      part: "Ⅲ. 트리 (8장)",
      intro: "다음 이진 트리에 대하여 물음에 답하시오.",
      figure: binaryTree,
    },
    [
      {
        label: "(1)",
        prompt: "중순위(중위) 탐방",
        format: "sequence" as const,
        compute: { algo: "inorder" as const },
        answer: "F-D-H-G-I-B-E-A-C",
        explanation:
          "왼쪽 → 뿌리 → 오른쪽. D의 왼쪽 F, D, 그다음 G 서브트리 H-G-I, 이어서 B, E, A, C.",
      },
      {
        label: "(2)",
        prompt: "전순위(전위) 탐방",
        format: "sequence" as const,
        compute: { algo: "preorder" as const },
        answer: "A-B-D-F-G-H-I-E-C",
        explanation: "뿌리 → 왼쪽 → 오른쪽. 뿌리 A부터 왼쪽으로 내려가며 적는다.",
      },
      {
        label: "(3)",
        prompt: "후순위(후위) 탐방",
        format: "sequence" as const,
        compute: { algo: "postorder" as const },
        answer: "F-H-I-G-D-E-B-C-A",
        explanation: "왼쪽 → 오른쪽 → 뿌리. 뿌리 A가 맨 마지막.",
      },
      {
        label: "(4)",
        prompt: "트리의 높이 (루트의 레벨 = 0)",
        format: "number" as const,
        compute: { algo: "tree-height" as const },
        answer: "4",
        explanation: "가장 깊은 H, I가 A-B-D-G 아래 레벨 4.",
      },
      {
        label: "(5)",
        prompt: "잎 노드의 개수",
        format: "number" as const,
        compute: { algo: "leaf-count" as const },
        answer: "5",
        explanation: "자식이 없는 F, H, I, E, C의 5개.",
      },
    ].map((s) => ({
      ...s,
      stem: `그림의 이진 트리에서 ${s.prompt}를 구하시오.`,
      topic: "트리 순회",
    })),
  ),
  ...group(
    {
      no: 8,
      points: 10,
      intro:
        "다음 그래프에서 최소 비용 생성 트리를 구하시오. (가중치가 모두 달라서 순서가 하나로 정해진다)",
      figure: mstGraph,
    },
    [
      {
        label: "(1)",
        prompt: "크루스칼: 연결선이 추가되는 순서",
        format: "edge-sequence" as const,
        compute: { algo: "kruskal-order" as const },
        answer: "ef, bd, ac, de, bc",
        explanation:
          "가중치가 작은 순서로 1, 2, 3, 4를 넣고, 5(bc)를 넣으면 모두 연결된다. 6(cd)은 순환을 만든다.",
      },
      {
        label: "(2)",
        prompt: "프림(a에서 시작): 연결선이 추가되는 순서",
        format: "edge-sequence" as const,
        compute: { algo: "prim-order" as const, source: "a" },
        answer: "ac, bc, bd, de, ef",
        explanation:
          "트리에 붙은 연결선 중 가장 싼 것을 하나씩: ac(3), bc(5), bd(2), de(4), ef(1).",
      },
      {
        label: "(3)",
        prompt: "최소 비용",
        format: "number" as const,
        compute: { algo: "mst-weight" as const },
        answer: "15",
        explanation: "1 + 2 + 3 + 4 + 5 = 15. 크루스칼과 프림은 순서만 다르고 고른 연결선은 같다.",
      },
    ].map((s) => ({
      ...s,
      stem: `그림의 가중 그래프에서 최소 비용 생성 트리의 ${s.prompt}를 구하시오.`,
      topic: "최소 비용 생성 트리",
    })),
  ),
  ...group(
    {
      no: 9,
      points: 9,
      part: "Ⅳ. 점화식과 일반항 (9장)",
      intro:
        "점화식 aₙ = aₙ₋₁ + 6aₙ₋₂ (n ≥ 3), a₁ = 1, a₂ = 13의 일반항을 구하시오. (초기조건이 a₀가 아님에 주의)",
    },
    [
      {
        label: "(1)",
        prompt: "특성방정식의 두 근",
        format: "number-set" as const,
        answer: "3, -2",
        explanation: "r² = r + 6, 즉 r² − r − 6 = (r − 3)(r + 2) = 0.",
      },
      {
        label: "(2)",
        prompt: "일반항 aₙ",
        format: "expression" as const,
        variable: "n" as const,
        recurrence: {
          coefficients: [1, 6],
          initial: [
            { n: 1, value: 1 },
            { n: 2, value: 13 },
          ],
        },
        answer: "3^n+(-2)^n",
        explanation:
          "aₙ = A·3ⁿ + B(−2)ⁿ에 n=1, 2를 넣으면 3A − 2B = 1, 9A + 4B = 13. 풀면 A = 1, B = 1.",
      },
    ].map((s) => ({
      ...s,
      stem: `점화식 aₙ = aₙ₋₁ + 6aₙ₋₂, a₁ = 1, a₂ = 13에서 ${s.prompt}를 구하시오.`,
      topic: "선형 점화식(서로 다른 근)",
    })),
  ),
  ...group(
    {
      no: 10,
      points: 9,
      intro: "점화식 aₙ = −6aₙ₋₁ − 9aₙ₋₂ (n ≥ 2), a₀ = 1, a₁ = 0의 일반항을 구하시오.",
    },
    [
      {
        label: "(1)",
        prompt: "특성방정식의 근",
        format: "number-set" as const,
        answer: "-3",
        explanation: "r² + 6r + 9 = (r + 3)² = 0이라 −3이 중근이다.",
      },
      {
        label: "(2)",
        prompt: "일반항 aₙ",
        format: "expression" as const,
        variable: "n" as const,
        recurrence: {
          coefficients: [-6, -9],
          initial: [
            { n: 0, value: 1 },
            { n: 1, value: 0 },
          ],
        },
        answer: "(1-n)(-3)^n",
        explanation: "중근이면 aₙ = (A + Bn)(−3)ⁿ. a₀ = A = 1, a₁ = (1 + B)(−3) = 0에서 B = −1.",
      },
    ].map((s) => ({
      ...s,
      stem: `점화식 aₙ = −6aₙ₋₁ − 9aₙ₋₂, a₀ = 1, a₁ = 0에서 ${s.prompt}를 구하시오.`,
      topic: "선형 점화식(중근)",
    })),
  ),
];

/** One QuizQuestion per blank, with the header on the first one. */
export const DISCRETE_MATH_R3: QuizQuestionT[] = items.map(({ group: g, sub }, index) => {
  const { stem, answer, explanation, topic, ...paper } = sub;
  const subCount = items.filter((i) => i.group.no === g.no).length;
  return {
    id: index + 1,
    kind: "short-answer",
    difficulty: "보통",
    topic,
    stem,
    choices: null,
    answer,
    explanation,
    evidence: "",
    evidencePage: null,
    paper: {
      ...paper,
      ...(index === 0 ? { header } : {}),
      group: g,
      points: Math.round((g.points / subCount) * 100) / 100,
    },
  } as QuizQuestionT;
});
