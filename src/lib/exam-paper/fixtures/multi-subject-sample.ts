import type { QuizQuestionT } from "@/lib/schemas";
import type { PaperGroupT, PaperItemT } from "../schema";

/**
 * A short paper across subjects (chemistry, physics, IT, semiconductors, English, calculus),
 * written for this project. It exercises the rich display: formulas, \ce{} chemistry, code
 * with line numbers, tables and a reading passage. Used by the paper preview and tests.
 */

type Sub = Omit<PaperItemT, "group" | "header"> & {
  stem: string;
  answer: string;
  explanation: string;
  topic: string;
  trap?: string;
};

const groups: Array<{ group: PaperGroupT; subs: Sub[] }> = [
  {
    group: {
      no: 1,
      points: 20,
      part: "Ⅰ. 화학 평형",
      intro: "다음 반응에 대하여 물음에 답하시오.\n\\[\\ce{N2(g) + 3H2(g) <=> 2NH3(g)}\\]",
    },
    subs: [
      {
        label: "(1)",
        prompt: "\\ce{N2} 2.0 mol이 모두 반응할 때 생기는 \\ce{NH3}의 몰수(mol)",
        format: "number",
        steps: ["계수비 \\(\\ce{N2} : \\ce{NH3} = 1 : 2\\)", "\\(2.0 \\times 2 = 4.0\\) mol"],
        stem: "N2 + 3H2 ⇌ 2NH3 반응에서 N2 2.0 mol이 모두 반응할 때 생기는 NH3의 몰수를 구하시오.",
        answer: "4",
        explanation: "반응식의 계수비가 N2 : NH3 = 1 : 2라서 N2 2.0 mol에서 NH3 4.0 mol이 생긴다.",
        trap: "H2의 계수 3을 곱해 6.0 mol로 적는 실수",
        topic: "화학 반응의 양적 관계",
      },
      {
        label: "(2)",
        prompt: "평형 상수 \\(K_c\\) 식의 분모에 들어가는 것",
        format: "select",
        options: [
          "\\([\\ce{NH3}]^2\\)",
          "\\([\\ce{N2}][\\ce{H2}]^3\\)",
          "\\([\\ce{N2}] + 3[\\ce{H2}]\\)",
          "\\([\\ce{NH3}]\\)",
        ],
        steps: [
          "\\(K_c = \\dfrac{[\\ce{NH3}]^2}{[\\ce{N2}][\\ce{H2}]^3}\\)",
          "반응물 농도를 계수만큼 거듭제곱해 곱한다",
        ],
        stem: "N2 + 3H2 ⇌ 2NH3 반응의 평형 상수 Kc 식에서 분모에 들어가는 것을 고르시오.",
        answer: "\\([\\ce{N2}][\\ce{H2}]^3\\)",
        explanation:
          "평형 상수는 생성물 농도 곱을 반응물 농도 곱으로 나눈 값이고, 계수는 지수가 된다.",
        trap: "계수를 지수가 아니라 곱하는 수로 쓰는 실수",
        topic: "평형 상수",
      },
    ],
  },
  {
    group: {
      no: 2,
      points: 15,
      part: "Ⅱ. 역학",
      intro: "정지 상태에서 떨어뜨린 물체의 낙하 거리를 쟀다. 공기 저항은 무시한다.",
      table: {
        caption: "낙하 실험 결과",
        header: ["시간 \\(t\\) (s)", "낙하 거리 \\(d\\) (m)"],
        rows: [
          ["1", "4.9"],
          ["2", "19.6"],
          ["3", "44.1"],
        ],
      },
    },
    subs: [
      {
        label: "(1)",
        prompt: "\\(t = 4\\) s일 때 낙하 거리(m)",
        format: "number",
        steps: [
          "\\(d = \\frac{1}{2} g t^2\\)이고 표에서 \\(g = 9.8\\,\\mathrm{m/s^2}\\)",
          "\\(\\frac{1}{2} \\times 9.8 \\times 4^2 = 78.4\\)",
        ],
        stem: "정지 상태에서 떨어진 물체가 1초에 4.9 m, 2초에 19.6 m 떨어졌다면 4초 동안 떨어진 거리는 몇 m인가?",
        answer: "78.4",
        explanation:
          "낙하 거리는 시간의 제곱에 비례한다. 1초에 4.9 m이므로 4초에는 4.9 × 16 = 78.4 m다.",
        trap: "시간에 비례한다고 보고 4.9 × 4 = 19.6으로 적는 실수",
        topic: "자유 낙하",
      },
    ],
  },
  {
    group: {
      no: 3,
      points: 20,
      part: "Ⅲ. 프로그래밍",
      intro: "다음 파이썬 코드를 보고 물음에 답하시오.",
      code: {
        language: "python",
        source:
          "def f(n):\n    if n <= 1:\n        return n  # base case\n    return f(n - 1) + f(n - 2)\n\nprint([f(i) for i in range(7)])",
      },
    },
    subs: [
      {
        label: "(1)",
        prompt: "`f(6)`의 값",
        format: "number",
        steps: ["f(0)=0, f(1)=1", "f(2)=1, f(3)=2, f(4)=3, f(5)=5", "f(6) = f(5) + f(4) = 8"],
        stem: "f(n) = f(n-1) + f(n-2), f(0)=0, f(1)=1로 정의한 재귀 함수에서 f(6)의 값을 구하시오.",
        answer: "8",
        explanation: "피보나치 수열이다. 0, 1, 1, 2, 3, 5, 8이므로 f(6)은 8이다.",
        trap: "f(1)부터 1, 1로 세어 f(6)을 13으로 적는 실수",
        topic: "재귀 함수",
      },
      {
        label: "(2)",
        prompt: "`f(n)`의 시간 복잡도로 가장 알맞은 것",
        format: "select",
        options: ["\\(O(n)\\)", "\\(O(n \\log n)\\)", "\\(O(n^2)\\)", "\\(O(2^n)\\)"],
        steps: ["한 번 부를 때마다 자기를 두 번 부른다", "호출 수가 지수적으로 늘어난다"],
        stem: "메모 없이 f(n-1)과 f(n-2)를 재귀로 부르는 피보나치 함수의 시간 복잡도로 가장 알맞은 것을 고르시오.",
        answer: "\\(O(2^n)\\)",
        explanation:
          "같은 값을 여러 번 다시 계산해서 호출 수가 지수적으로 늘어난다. 메모를 쓰면 O(n)이 된다.",
        topic: "시간 복잡도",
      },
    ],
  },
  {
    group: {
      no: 4,
      points: 15,
      part: "Ⅳ. 반도체",
      intro:
        "실리콘에 도너를 \\(N_D = 10^{16}\\,\\mathrm{cm^{-3}}\\) 도핑했다. 상온에서 \\(n_i = 1.5 \\times 10^{10}\\,\\mathrm{cm^{-3}}\\)이고 도너는 모두 이온화된다.",
    },
    subs: [
      {
        label: "(1)",
        prompt: "이 반도체의 종류",
        format: "select",
        options: ["n형", "p형", "진성"],
        steps: ["도너는 전자를 내놓는다", "다수 캐리어가 전자이므로 n형"],
        stem: "실리콘에 도너 불순물을 도핑한 반도체의 종류를 고르시오.",
        answer: "n형",
        explanation: "도너는 전자를 하나 내놓는 불순물이라 전자가 다수 캐리어가 되는 n형이 된다.",
        topic: "도핑",
      },
      {
        label: "(2)",
        prompt: "정공 농도 \\(p\\) (\\(\\mathrm{cm^{-3}}\\))",
        format: "number",
        steps: [
          "\\(n \\approx N_D = 10^{16}\\)",
          "\\(p = \\dfrac{n_i^2}{n} = \\dfrac{(1.5 \\times 10^{10})^2}{10^{16}} = 2.25 \\times 10^{4}\\)",
        ],
        stem: "ND = 1e16 cm^-3, ni = 1.5e10 cm^-3인 n형 실리콘에서 정공 농도를 구하시오.",
        answer: "2.25e4",
        explanation:
          "질량 작용 법칙 np = ni²에서 p = ni² / ND = 2.25×10²⁰ / 10¹⁶ = 2.25×10⁴ cm⁻³이다.",
        trap: "ni를 제곱하지 않아 1.5×10⁻⁶으로 적는 실수",
        topic: "캐리어 농도",
      },
    ],
  },
  {
    group: {
      no: 5,
      points: 15,
      part: "Ⅴ. 영어 독해",
      intro:
        "다음 글을 읽고 물음에 답하시오.\n\nMany students believe that cramming the night before an exam is the best way to study. However, research shows that spacing out study sessions helps memory last longer. When we review material several times over a few days, our brain has (A) ______ to strengthen the connections it has made.",
    },
    subs: [
      {
        label: "(1)",
        prompt: "빈칸 (A)에 들어갈 말",
        format: "select",
        options: ["time", "money", "noise", "doubt"],
        steps: ["앞 문장: 며칠에 걸쳐 여러 번 복습", "그래서 연결을 굳힐 '시간'이 생긴다"],
        stem: "공부를 며칠에 나눠 하면 뇌가 연결을 굳힐 ( )를 갖게 된다는 글에서 빈칸에 들어갈 말을 고르시오.",
        answer: "time",
        explanation:
          "여러 날에 걸쳐 복습하면 뇌가 연결을 강화할 시간을 갖는다는 흐름이므로 time이 알맞다.",
        topic: "빈칸 추론",
      },
      {
        label: "(2)",
        prompt: "윗글의 cramming과 뜻이 가장 가까운 것",
        format: "select",
        options: [
          "studying hard at the last minute",
          "sleeping early before a test",
          "reviewing over several days",
          "asking a teacher for help",
        ],
        steps: ["the night before an exam과 함께 쓰였다", "시험 직전에 몰아서 공부하는 것"],
        stem: "시험 전날 밤 몰아서 공부하는 것을 뜻하는 cramming과 뜻이 가장 가까운 것을 고르시오.",
        answer: "studying hard at the last minute",
        explanation: "cramming은 시험 직전에 벼락치기로 몰아서 공부하는 것을 말한다.",
        trap: "뒤 문장의 spacing out과 헷갈려 reviewing over several days를 고르는 실수",
        topic: "어휘",
      },
    ],
  },
  {
    group: {
      no: 6,
      points: 15,
      part: "Ⅵ. 미적분·선형대수",
      intro: "다음 값을 구하시오.",
    },
    subs: [
      {
        label: "(1)",
        prompt: "\\(\\displaystyle\\lim_{x \\to 0} \\frac{\\sin 3x}{x}\\)",
        format: "number",
        steps: [
          "\\(\\dfrac{\\sin 3x}{x} = 3 \\cdot \\dfrac{\\sin 3x}{3x}\\)",
          "\\(\\lim_{u \\to 0} \\frac{\\sin u}{u} = 1\\)이므로 답은 3",
        ],
        stem: "x가 0으로 갈 때 sin 3x / x의 극한값을 구하시오.",
        answer: "3",
        explanation: "sin u / u → 1을 쓰려고 3x로 맞추면 3 × 1 = 3이다.",
        topic: "삼각함수의 극한",
      },
      {
        label: "(2)",
        prompt: "\\(\\displaystyle\\int_0^1 (3x^2 + 2x)\\,dx\\)",
        format: "number",
        steps: ["부정적분 \\(x^3 + x^2\\)", "\\((1 + 1) - 0 = 2\\)"],
        stem: "0부터 1까지 3x² + 2x를 적분한 값을 구하시오.",
        answer: "2",
        explanation: "3x² + 2x의 부정적분은 x³ + x²이고, 1을 넣으면 2, 0을 넣으면 0이라 2다.",
        topic: "정적분",
      },
      {
        label: "(3)",
        prompt: "행렬 \\(A = \\begin{pmatrix} 2 & 1 \\\\ 1 & 3 \\end{pmatrix}\\)의 행렬식",
        format: "number",
        steps: ["\\(\\det A = ad - bc\\)", "\\(2 \\cdot 3 - 1 \\cdot 1 = 5\\)"],
        stem: "2×2 행렬 [[2, 1], [1, 3]]의 행렬식을 구하시오.",
        answer: "5",
        explanation: "2×2 행렬의 행렬식은 ad − bc이므로 6 − 1 = 5다.",
        topic: "행렬식",
      },
    ],
  },
];

const header: PaperItemT["header"] = {
  title: "여러 과목 표시 확인용 연습 시험지",
  scope: "화학 평형 · 역학 · 프로그래밍 · 반도체 · 영어 독해 · 미적분",
  minutes: 40,
  totalPoints: 100,
};

export const MULTI_SUBJECT_SAMPLE: QuizQuestionT[] = groups
  .flatMap(({ group, subs }) => subs.map((sub) => ({ group, sub, count: subs.length })))
  .map(({ group, sub, count }, index) => {
    const { stem, answer, explanation, topic, trap, ...paper } = sub;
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
      trapAnalysis: trap ?? null,
      paper: {
        ...paper,
        ...(index === 0 ? { header } : {}),
        group,
        points: Math.round((group.points / count) * 100) / 100,
      },
    } as QuizQuestionT;
  });
