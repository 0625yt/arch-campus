import ExcelJS from "exceljs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { extractTimetableGridFromXlsx } from "./xlsx-grid";
import {
  actualCounts,
  cellText,
  columnLetters,
  isMergeChild,
  readXlsx,
  resolvedCellText,
} from "./xlsx-reader";

async function workbookBytes(build: (workbook: ExcelJS.Workbook) => void): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  build(workbook);
  return new Uint8Array((await workbook.xlsx.writeBuffer()) as ArrayBuffer);
}

describe("readXlsx", () => {
  it("reads strings, rich text, numbers, formulas, booleans, errors and dates", async () => {
    const bytes = await workbookBytes((workbook) => {
      const sheet = workbook.addWorksheet("가상 성적");
      sheet.getCell("A1").value = "항목";
      sheet.getCell("B1").value = { richText: [{ text: "총" }, { text: "점" }] };
      sheet.getCell("A2").value = 30.5;
      sheet.getCell("B2").value = { formula: "A2*2", result: 61 };
      sheet.getCell("C2").value = true;
      sheet.getCell("D2").value = { error: "#DIV/0!" };
      sheet.getCell("E2").value = new Date(Date.UTC(2026, 2, 2));
      sheet.getCell("F2").value = { text: "강의계획서", hyperlink: "https://example.com" };
    });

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
    const bytes = await workbookBytes((workbook) => {
      const sheet = workbook.addWorksheet("시간표");
      sheet.mergeCells("B2:B4");
      sheet.getCell("B2").value = "자료구조";
    });

    const [sheet] = readXlsx(bytes).sheets;

    expect(sheet.merges.map((m) => m.ref)).toEqual(["B2:B4"]);
    expect(isMergeChild(sheet, 2, 2)).toBe(false);
    expect(isMergeChild(sheet, 3, 2)).toBe(true);
    expect(resolvedCellText(sheet, 4, 2)).toBe("자료구조");
    expect(resolvedCellText(sheet, 5, 2)).toBe("");
    expect(actualCounts(sheet)).toEqual({ rows: 1, columns: 1 });
  });

  it("keeps every sheet, including empty ones, in workbook order", async () => {
    const bytes = await workbookBytes((workbook) => {
      workbook.addWorksheet("1학기").getCell("A1").value = "월";
      workbook.addWorksheet("빈 시트");
    });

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
    const bytes = await workbookBytes((workbook) => {
      const sheet = workbook.addWorksheet("시간표");
      sheet.getRow(1).values = ["교시", "월", "화", "수", "목", "금"];
      sheet.getCell("A2").value = "1교시";
      sheet.getCell("A3").value = "2교시";
      sheet.mergeCells("B2:B3");
      sheet.getCell("B2").value = "자료구조";
      sheet.getCell("D3").value = "운영체제";
    });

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
