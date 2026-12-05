import { describe, expect, it } from "vitest";
import {
  CourseExamProfile,
  emptyExamProfile,
  examCoverage,
  examKind,
  matchExamMaterials,
  parseExamInstructions,
} from "./course-exam";

import { examFixtures, professorExample } from "./eval/fixtures/course-exam";

describe("professor exam profile", () => {
  it("normalizes assignment-name punctuation without replacing missing disclosure rules with generic AI slides", () => {
    const assignment = {
      id: "00000000-0000-4000-8000-000000000009",
      title: "요약하기_과제_안내.pdf",
      readable: true,
    };
    expect(matchExamMaterials("요약하기 <과제> 안내", [...examFixtures, assignment])).toEqual([
      assignment.id,
    ]);
    expect(matchExamMaterials(" < > ", examFixtures)).toEqual([]);
  });
  it("surfaces additional professor conditions that were not imported into the item table", () => {
    const parsed = parseExamInstructions(
      `${professorExample}\n모든 답안은 서술형으로 작성하시오.`,
      examFixtures,
    );
    expect(parsed.items).toHaveLength(9);
    expect(parsed.warnings).toEqual([expect.stringContaining("모든 답안은 서술형")]);
  });
  it("expands 5–6 into distinct three-point slots and preserves all 30 points", () => {
    const parsed = parseExamInstructions(professorExample, examFixtures);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.totalPoints).toBe(30);
    expect(parsed.items.map((i) => i.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(parsed.items.map((i) => i.points)).toEqual([2, 3, 3, 5, 3, 3, 2, 4, 5]);
    expect(parsed.items[1].answerFormat).toBe("sentence");
    expect(parsed.items[8].answerFormat).toBe("paragraph");
    expect(examKind(parsed.items[1].answerFormat)).toBe("essay");
  });
  it("flags the missing commentary and assignment disclosure sources, not generic AI slides", () => {
    const parsed = parseExamInstructions(professorExample, examFixtures);
    const c = examCoverage({ ...emptyExamProfile(), ...parsed }, examFixtures);
    expect(c.validTotal).toBe(true);
    expect(c.missing.map((i) => i.number)).toEqual([4, 8]);
    expect(c.ready).toHaveLength(7);
    expect(c.points).toBe(21);
    expect(parsed.items[8].materialIds).toEqual(examFixtures.slice(0, 2).map((m) => m.id));
  });
  it("matches decomposed Korean titles and only the designated weekly subsection", () => {
    const ids = matchExamMaterials(
      "4주차 1. 사실적 읽기 방법",
      examFixtures.map((m) => ({ ...m, title: m.title.normalize("NFD") })),
    );
    expect(ids).toEqual([examFixtures[2].id]);
    expect(matchExamMaterials("5주차 2. 논평하기 이해와 실제", examFixtures)).toEqual([]);
  });
  it("requires confirmation for an unparseable numbered instruction or ambiguous range points", () => {
    expect(parseExamInstructions("1. 주제문을 쓰시오", []).warnings.length).toBeGreaterThan(0);
    expect(parseExamInstructions("5~6. 오류 이해 (6점) - 7주차", []).items).toEqual([]);
  });
  it("treats unreadable, deleted, or partly unavailable source selections as missing", () => {
    const parsed = parseExamInstructions(professorExample, examFixtures);
    const c = examCoverage(
      { ...emptyExamProfile(), ...parsed },
      examFixtures.map((m) => ({ ...m, readable: !m.title.startsWith("4.1.") })),
    );
    expect(c.missing.map((i) => i.number)).toEqual([1, 2, 4, 7, 8]);
  });
  it("blocks score mismatches and duplicate ordinals", () => {
    const parsed = parseExamInstructions(professorExample, examFixtures);
    expect(
      examCoverage({ ...emptyExamProfile(), ...parsed, totalPoints: 35 }, examFixtures).validTotal,
    ).toBe(false);
    expect(
      CourseExamProfile.safeParse({
        ...emptyExamProfile(),
        items: [parsed.items[0], parsed.items[0]],
      }).success,
    ).toBe(false);
  });
});
