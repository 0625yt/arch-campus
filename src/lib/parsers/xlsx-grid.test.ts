import { describe, expect, it } from "vitest";
import { buildXlsx } from "./xlsx-fixture";
import { extractTimetableGridFromXlsx, extractXlsxLayout } from "./xlsx-grid";

describe("Excel timetable structure", () => {
  it("preserves cell addresses and merge ranges for dual-panel row-list schedules", async () => {
    const bytes = buildXlsx([
      {
        name: "시간표",
        merges: ["A1:K1"],
        rows: [
          ["2026학년도 1학기 기본시간표"],
          [],
          [
            "요일",
            "강의시간",
            "1학년 과목명",
            "강의실",
            "교수",
            "",
            "요일",
            "강의시간",
            "2학년 과목명",
            "강의실",
            "교수",
          ],
          [
            "월",
            "10:00~13:00",
            "보험심사",
            "301",
            "손민희",
            "",
            "화",
            "13:00~15:00",
            "병원전산",
            "201",
            "박정숙",
          ],
        ],
      },
    ]);

    const layout = await extractXlsxLayout(bytes);

    expect(layout.ok).toBe(true);
    if (!layout.ok) return;
    expect(layout.markdown).toContain("병합 셀: A1:K1");
    expect(layout.markdown).toContain('R4: A="월"');
    expect(layout.markdown).toContain('G="화"');
    expect(layout.markdown).toContain('I="병원전산"');
    expect(layout.likelyCourseCatalog).toBe(false);
  });

  it("recognizes a full course catalog instead of silently importing its first rows", async () => {
    const rows = [
      ["학년", "교과목명", "과목코드", "분반", "학점", "담당교수명", "요일 및 시간", "강의실"],
    ];
    for (let index = 1; index <= 31; index += 1) {
      rows.push(["1", `강좌 ${index}`, `C${index}`, "001", "3", "교수", `화${index}`, "101"]);
    }
    const layout = await extractXlsxLayout(buildXlsx([{ name: "시간표", rows }]));

    expect(layout.ok).toBe(true);
    if (!layout.ok) return;
    expect(layout.sheets[0].catalogLikeRows).toBe(31);
    expect(layout.likelyCourseCatalog).toBe(true);
  });

  it("still prefers compact weekday-grid markdown when the standard form exists", async () => {
    const bytes = buildXlsx([
      {
        name: "시간표",
        rows: [
          ["교시", "월", "화", "수", "목", "금"],
          ["1교시", "자료구조", "", "", "", ""],
        ],
      },
    ]);

    const result = await extractTimetableGridFromXlsx(bytes, {
      headerKeywords: ["일", "월", "화", "수", "목", "금", "토"],
      minMatches: 4,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.grids[0].markdown).toContain("자료구조");
  });
});
