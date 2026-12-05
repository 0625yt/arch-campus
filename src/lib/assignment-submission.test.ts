import { expect, it } from "vitest";
import { reconcileSubmissionFindings } from "./assignment-submission";

it("requires real document evidence and leaves formatting and missing checks for manual review", () => {
  const criteria = [
    "차이점을 설명한다.",
    "출처를 명시한다.",
    "줄 간격은 160%로 작성한다.",
    "사례를 두 개 포함한다.",
  ];
  const output = reconcileSubmissionFindings(
    criteria,
    "=== Page 2 ===\n두 제도는 적용 대상이 서로 다릅니다. 줄 간격은 160%로 작성한다.",
    {
      checks: [
        {
          criterion: 1,
          status: "met",
          quote: "두 제도는 적용 대상이 서로 다릅니다.",
          next: "비교 기준을 확인하세요.",
        },
        {
          criterion: 2,
          status: "met",
          quote: "학술지 출처와 쪽수를 적었다.",
          next: "출처가 남아 있는지 확인하세요.",
        },
        {
          criterion: 3,
          status: "met",
          quote: "줄 간격은 160%로 작성한다.",
          next: "파일에서 확인하세요.",
        },
      ],
    },
  );
  expect(output.map(({ status }) => status)).toEqual([
    "met",
    "uncertain",
    "uncertain",
    "uncertain",
  ]);
  expect(output[0]).toMatchObject({ quote: "두 제도는 적용 대상이 서로 다릅니다.", page: 2 });
  expect(output[1].quote).toBe("");
});
