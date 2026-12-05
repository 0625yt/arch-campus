import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildXlsx } from "./xlsx-fixture";
import { extractTimetableGridFromXlsx } from "./xlsx-grid";
import {
  actualCounts,
  cellText,
  columnLetters,
  isMergeChild,
  readXlsx,
  resolvedCellText,
} from "./xlsx-reader";

describe("readXlsx", () => {
  it("reads strings, rich text, numbers, formulas, booleans, errors and dates", async () => {
    const bytes = buildXlsx([
      {
        name: "가상 성적",
        cells: {
          A1: "항목",
          B1: { rich: ["총", "점"] },
          A2: 30.5,
          B2: { formula: "A2*2", result: 61 },
          C2: true,
          D2: { error: "#DIV/0!" },
          E2: { date: "2026-03-02" },
          F2: { inline: "강의계획서" },
        },
      },
    ]);

    const [sheet] = readXlsx(bytes).sheets;

    expect(sheet.name).toBe("가상 성적");
    expect(cellText(sheet, 1, 1)).toBe("항목");
    expect(cellText(sheet, 1, 2)).toBe("총점");
    expect(cellText(sheet, 2, 1)).toBe("30.5");
    expect(cellText(sheet, 2, 2)).toBe("61");
    expect(cellText(sheet, 2, 3)).toBe("true");
    expect(cellText(sheet, 2, 4)).toBe("#DIV/0!");
    expect(cellText(sheet, 2, 5)).toBe("2026-03-02");
    expect(cellText(sheet, 2, 6)).toBe("강의계획서");
  });

  it("keeps merge ranges and resolves merged children to the master value", async () => {
    const bytes = buildXlsx([{ name: "시간표", merges: ["B2:B4"], cells: { B2: "자료구조" } }]);

    const [sheet] = readXlsx(bytes).sheets;

    expect(sheet.merges.map((m) => m.ref)).toEqual(["B2:B4"]);
    expect(isMergeChild(sheet, 2, 2)).toBe(false);
    expect(isMergeChild(sheet, 3, 2)).toBe(true);
    expect(resolvedCellText(sheet, 4, 2)).toBe("자료구조");
    expect(resolvedCellText(sheet, 5, 2)).toBe("");
    expect(actualCounts(sheet)).toEqual({ rows: 1, columns: 1 });
  });

  it("keeps every sheet, including empty ones, in workbook order", async () => {
    const bytes = buildXlsx([{ name: "1학기", cells: { A1: "월" } }, { name: "빈 시트" }]);

    expect(readXlsx(bytes).sheets.map((s) => s.name)).toEqual(["1학기", "빈 시트"]);
  });

  it("uses the 1904 date system when the workbook asks for it", () => {
    const bytes = zipSync({
      "xl/workbook.xml": strToU8(
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr date1904="1"/><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>',
      ),
      "xl/_rels/workbook.xml.rels": strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
      ),
      "xl/styles.xml": strToU8(
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
      ),
      "xl/worksheets/sheet1.xml": strToU8(
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" s="1"><v>0</v></c><c r="B1" t="inlineStr"><is><t>인라인</t></is></c></row></sheetData></worksheet>',
      ),
    });

    const [sheet] = readXlsx(bytes).sheets;

    expect(cellText(sheet, 1, 1)).toBe("1904-01-01");
    expect(cellText(sheet, 1, 2)).toBe("인라인");
  });

  it("rejects bytes that are not an XLSX zip", () => {
    expect(() => readXlsx(new Uint8Array([1, 2, 3]))).toThrow();
    expect(() => readXlsx(zipSync({ "hello.txt": strToU8("hi") }))).toThrow(/workbook/);
  });

  it("converts column numbers to letters", () => {
    expect(columnLetters(1)).toBe("A");
    expect(columnLetters(26)).toBe("Z");
    expect(columnLetters(27)).toBe("AA");
    expect(columnLetters(703)).toBe("AAA");
  });
});

describe("timetable grid with merged lectures", () => {
  it("fills a lecture merged over several periods into each period row", async () => {
    const bytes = buildXlsx([
      {
        name: "시간표",
        merges: ["B2:B3"],
        rows: [["교시", "월", "화", "수", "목", "금"]],
        cells: { A2: "1교시", A3: "2교시", B2: "자료구조", D3: "운영체제" },
      },
    ]);

    const result = await extractTimetableGridFromXlsx(bytes, {
      headerKeywords: ["월", "화", "수", "목", "금"],
      minMatches: 4,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [grid] = result.grids;
    expect(grid.rows).toHaveLength(2);
    expect(grid.rows[0]).toMatchObject({ rowLabel: "1교시", cells: { 월: "자료구조" } });
    expect(grid.rows[1]).toMatchObject({
      rowLabel: "2교시",
      cells: { 월: "자료구조", 수: "운영체제" },
    });
  });

  it("reports unreadable files instead of throwing", async () => {
    const result = await extractTimetableGridFromXlsx(new Uint8Array([1, 2, 3]), {
      headerKeywords: ["월"],
      minMatches: 1,
    });
    expect(result).toMatchObject({ ok: false, reason: "read-failed" });
  });
});
