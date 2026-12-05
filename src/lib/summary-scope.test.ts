import { describe, expect, it } from "vitest";
import { readCoreSummary } from "@/lib/core-summary";
import type { SummarizeOutputT } from "@/lib/schemas";
import { prepareCoreSummary, validateCoreSummary } from "@/lib/services/core-summary";
import { readSummaryScope } from "./summary-scope";

const paragraph =
  "학습한 정보는 앞에서 다룬 내용을 바탕으로 다음 단계로 이동하고, 같은 조건을 적용한 뒤 결과를 비교하는 과정을 반복해서 설명하고 있습니다. ";
const full: SummarizeOutputT = {
  leadSentence: "강의 전체에서 표본과 오차의 관계를 확인합니다.",
  blocks: Array.from({ length: 100 }, (_, index) => [
    { type: "h2", content: `${index + 1}단원` } as const,
    ...Array.from({ length: 2 }, () => ({
      type: "para" as const,
      content: paragraph.repeat(3),
      sourcePage: index + 1,
    })),
  ]).flat(),
  keywords: ["표본", "오차", "비교"],
  reviewSpots: [{ title: "조건", why: "단원별로 적용 조건을 설명해 보세요." }],
  watermark: "검증에 쓰는 가상 학습 자료입니다.",
};

describe("저장된 전체 요약을 다시 쓰는 핵심 요약", () => {
  const input = prepareCoreSummary(full);
  const draft: Record<string, unknown> = {
    overview: "같은 기준으로 표본을 뽑으면 서로의 오차를 비교하기 쉬워요.",
    review: ["표본의 성격과 오차의 크기를 어떻게 연결해 설명할 수 있나요?"],
    ...Object.fromEntries(
      input.groups.map(({ key }, i) => [
        key,
        {
          title: `${i + 1}단원 · 표본을 비교하는 기준 ${i + 1}`,
          points: ["결과를 설명할 때 어떤 조건에서 비교했는지도 함께 적으세요."],
          details: ["표본이 독립일 때 SE = σ/√n을 사용하세요."],
        },
      ]),
    ),
  };

  it("소제목이 100개인 자료를 순서대로 묶으면서 모든 내용을 입력에 보존한다", () => {
    expect(input.userInput.length).toBeGreaterThan(40_000);
    expect(input.maxChars).toBe(6000);
    expect(input.groups).toHaveLength(7);
    const allTitles = input.groups.flatMap((group) =>
      [...group.text.matchAll(/^(\d+)단원$/gm)].map((match) => Number(match[1])),
    );
    expect(allTitles).toEqual(Array.from({ length: 100 }, (_, index) => index + 1));
    const result = validateCoreSummary(JSON.stringify(draft), input);
    expect(result.sections.map((section) => section.pages)).toEqual(
      input.groups.map((group) => group.pages),
    );
    expect(result.sections[0].title).toBe("표본을 비교하는 기준 1");
    expect(JSON.stringify(result)).not.toContain(paragraph);
  });

  it("필수 묶음이 누락되면 결과를 저장하지 않는다", () => {
    const { group1, ...missing } = draft;
    expect(group1).toBeDefined();
    expect(() => validateCoreSummary(JSON.stringify(missing), input)).toThrow(/group1/);
  });

  it("출력이 길어도 분량을 조절하고 원래 묶음과 공식·조건을 보존한다", () => {
    const long = {
      ...draft,
      ...Object.fromEntries(
        input.groups.map(({ key }) => [
          key,
          {
            title: "표본을 비교하는 기준",
            points: Array.from(
              { length: 10 },
              (_, index) => `${index + 1}. ${paragraph.repeat(5)}`,
            ),
            details: ["독립을 가정할 때만 SE = σ/√n을 사용하세요."],
          },
        ]),
      ),
    };
    const summary = validateCoreSummary(JSON.stringify(long), input);
    const chars =
      summary.overview.length +
      summary.review.join("").length +
      summary.sections.reduce(
        (n, s) => n + s.title.length + s.points.join("").length + s.details.join("").length,
        0,
      );
    expect(chars).toBeLessThanOrEqual(input.maxChars);
    expect(summary.sections).toHaveLength(input.groups.length);
    expect(
      summary.sections.every((s) =>
        s.details.includes("독립을 가정할 때만 SE = σ/√n을 사용하세요."),
      ),
    ).toBe(true);
  });

  it("현재 형식의 저장 결과만 재사용한다", () => {
    const content = validateCoreSummary(JSON.stringify(draft), input);
    expect(readCoreSummary(full)).toBeNull();
    expect(readCoreSummary({ ...full, coreSummary: { version: 0, content } })).toBeNull();
    expect(readCoreSummary({ ...full, coreSummary: { version: 1, content } })).toEqual(content);
    expect(readSummaryScope(undefined)).toBe("full");
    expect(readSummaryScope("both")).toBe("both");
  });
});
