import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { QuizVisual } from "@/lib/quiz-passage";
import { QuizPassage, QuizQuestionPrompt } from "./quiz-passage";

function renderPassage(passage: string, visual?: QuizVisual) {
  return renderToStaticMarkup(createElement(QuizPassage, { passage, visual }));
}

describe("QuizQuestionPrompt", () => {
  const stem = "실행 후 hello와 res의 문자열 값으로 옳은 것은?";
  const statements = 'let hello = new String("Hello"); let res = hello.concat("Javascript");';
  const code =
    "<pre><code>let hello = new String(&quot;Hello&quot;);\nlet res = hello.concat(&quot;Javascript&quot;);</code></pre>";

  it("puts the code before the question for stored inline and generated fenced questions", () => {
    const passage = ["```js", statements, "```"].join("\n");
    for (const props of [
      { stem: `${statements} ${stem}` },
      { stem, passage },
      { stem, passage: statements },
    ]) {
      const html = renderToStaticMarkup(createElement(QuizQuestionPrompt, props));
      expect(html).toContain(code);
      expect(html.indexOf(code)).toBeLessThan(html.indexOf(stem));
      expect(html.match(/let hello/gu)).toHaveLength(1);
    }
  });

  it("keeps semicolons in string literals and retains ordinary prose", () => {
    const html = renderToStaticMarkup(
      createElement(QuizQuestionPrompt, {
        stem: 'const value = "a;b"; const result = value.length; result의 값은?',
      }),
    );
    expect(html).toContain("&quot;a;b&quot;;\nconst result");

    const plain = "두 변수의 차이는 무엇인가?";
    expect(renderToStaticMarkup(createElement(QuizQuestionPrompt, { stem: plain }))).toBe(
      `<p>${plain}</p>`,
    );
  });
});

describe("QuizPassage", () => {
  it("renders a table with accessible headers and retains sparse cells and nearby conditions", () => {
    const html = renderPassage(
      [
        "단위는 ms",
        "| 선택자 | 값 |",
        "| :--- | ---: |",
        "| A\\|B | -10 |",
        "| C | |",
        "실온 기준",
      ].join("\n"),
    );
    expect(html).toContain("<table");
    expect(html.match(/scope="col"/gu)).toHaveLength(2);
    expect(html.match(/<td /gu)).toHaveLength(4);
    for (const value of ["단위는 ms", "실온 기준", "A|B", "-10"]) expect(html).toContain(value);
  });

  it("keeps code spacing and commands as literal text", () => {
    const html = renderPassage(["```html", "  <span>값</span>", "```"].join("\n"));
    expect(html).toContain("<pre><code>  &lt;span&gt;값&lt;/span&gt;</code></pre>");
    expect(html).not.toContain("<span>");
  });

  it("preserves incomplete table rows and legacy plain text", () => {
    const html = renderPassage("| 순서 | 값 |\n| --- | --- |\n| 값 하나 |");
    expect(html).not.toContain("<table");
    expect(html).toContain("| 값 하나 |");
    expect(renderPassage("기존 지문\n두 번째 줄")).toContain("기존 지문\n두 번째 줄");
  });

  it("labels an extracted figure description without dropping its details", () => {
    const html = renderPassage("[그림 설명]\n- A에서 B로 향하는 화살표\n- 가중치는 3");
    expect(html).toContain(">그림 설명</figcaption>");
    expect(html).toContain("- 가중치는 3");
  });

  it("draws signed bars with the zero baseline and preserves the source unit", () => {
    const html = renderPassage(
      "| 항목 | 온도 °C |\n| --- | --- |\n| A | -10 |\n| B | 20 |",
      "bar-chart",
    );
    expect(html).toContain("막대 그래프. 항목, 온도 °C · A -10, B 20");
    expect(html).toContain("left:0%;width:33.33333333333333%");
    expect(html).toContain("left:33.33333333333333%;width:66.66666666666667%");
  });

  it("puts non-uniform x values in their true positions on a line graph", () => {
    const html = renderPassage(
      "| x | y |\n| --- | --- |\n| 0 | -3 |\n| 1 | 9 |\n| 4 | 12 |",
      "line-graph",
    );
    expect(html).toContain("선 그래프. x, y · 0 -3, 1 9, 4 12");
    expect(html).toContain("left:122.25px");
    expect(html).toContain("그래프 값 보기");
  });

  it("renders directed weights and keeps the connections available as text", () => {
    const html = renderPassage("[가상 방향 그래프]\nA → B (4)\nB → C (2)", "network");
    expect(html).toContain("가상 방향 그래프");
    expect(html).toContain("방향 그래프. A → B, 가중치 4. B → C, 가중치 2");
    expect(html).toContain("연결과 가중치 보기");
  });
});
