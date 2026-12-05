import { expect, it } from "vitest";
import { prepareWizardSources, WizardMaterialIds } from "./wizard-sources";

const materials = Array.from({ length: 8 }, (_, index) => ({
  id: `1ec941f4-ef59-40d3-90c2-6489e9c8b1a${index}`,
  title: `실험 보고서 ${index + 1}`,
  fullText: `=== Page 1 ===\n${"수업 일정과 안내 내용입니다. ".repeat(700)}\n=== Page 12 ===\n비교 실험의 평균 응답 시간은 ${150 + index}밀리초였다.`,
}));

it("accepts eight distinct materials and rejects a ninth or duplicate", () => {
  const ids = materials.map((material) => material.id);
  expect(WizardMaterialIds.safeParse(ids).success).toBe(true);
  expect(
    WizardMaterialIds.safeParse([...ids, "1ec941f4-ef59-40d3-90c2-6489e9c8b1a8"]).success,
  ).toBe(false);
  expect(WizardMaterialIds.safeParse([ids[0], ids[0]]).success).toBe(false);
});

it("finds later pages from all eight sources and verifies the exact file, page and quote", () => {
  const sources = prepareWizardSources(materials, "비교 실험 평균 응답 시간");
  const ids = [
    ...sources.prompt.matchAll(/\[발췌 (S\d+-\d+) · 실험 보고서 \d+\]\n=== Page 12 ===/g),
  ].map((match) => match[1]);
  expect(ids).toHaveLength(8);
  const quote = "비교 실험의 평균 응답 시간은 157밀리초였다.";
  const valid = { sourceId: ids[7], quote };
  expect(
    sources.verify([
      valid,
      { ...valid, sourceId: ids[0] },
      { ...valid, quote: quote.replace("157", "175") },
    ]),
  ).toEqual([{ ...valid, materialId: materials[7].id, title: materials[7].title, page: 12 }]);

  const invalidDraft: { draft?: string; references: (typeof valid)[] } = {
    draft: `수치는 출처를 봐야 한다. [${ids[7]}] [S9-1]`,
    references: [valid],
  };
  sources.checkDraft(invalidDraft, "측정 시간 차이를 분석하고 싶다.");
  expect(invalidDraft.draft).toBeUndefined();
});

it("validates comma-separated citations and keeps tables out of draft prose", () => {
  const materials = [
    { id: "one", title: "방법", fullText: "물의 초기 온도는 60°C로 동일하게 맞추었다." },
    { id: "two", title: "고찰", fullText: "용기 입구로 빠져나가는 열은 통제하지 않았다." },
  ];
  const sources = prepareWizardSources(materials, "온도");
  const references = materials.map(({ fullText }, index) => ({
    sourceId: `S${index + 1}-1`,
    quote: fullText,
  }));
  const draft = {
    draft:
      "초기 조건과 열 손실은 별도로 해석해야 한다 [S1-1, S2-1].\n\n[측정 결과 표]\n| 관측 | 단위 |",
    references,
  };
  sources.checkDraft(draft, "열 손실을 구분하고 싶다.");
  expect(draft.draft).toBe("초기 조건과 열 손실은 별도로 해석해야 한다 [S1-1, S2-1].");
});
