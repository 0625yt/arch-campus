import { DOMParser, type Element } from "@xmldom/xmldom";
import { type Unzipped, unzipSync } from "fflate";
import { logServerError } from "@/lib/server-log";
import { type ParseBytes, toUint8Array } from "./types";

/**
 * Minimal read-only XLSX reader.
 *
 * Reads only what the parsers need: sheet names, cell text (shared/inline/rich
 * strings, cached formula results, booleans, errors, date-formatted numbers) and
 * merge ranges. It never evaluates formulas and never writes workbooks, which is
 * why it replaces ExcelJS (whose write-side dependencies pulled in a vulnerable
 * `glob`).
 */

export interface XlsxCellAddress {
  /** 1-based row number */
  row: number;
  /** 1-based column number */
  col: number;
}

export interface XlsxMerge {
  /** Original reference, e.g. "A1:K1" */
  ref: string;
  start: XlsxCellAddress;
  end: XlsxCellAddress;
}

export interface XlsxSheet {
  name: string;
  /** Rows (1-based) → columns (1-based) → cell text. Only non-empty cells. */
  rows: Map<number, Map<number, string>>;
  merges: XlsxMerge[];
}

export interface XlsxWorkbook {
  sheets: XlsxSheet[];
}

export class XlsxReadError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "XlsxReadError";
  }
}

// Zip-bomb guards: an Excel timetable/grade sheet is far below these.
const MAX_ENTRY_BYTES = 64 * 1024 * 1024;
const MAX_TOTAL_BYTES = 160 * 1024 * 1024;
const MAX_CELLS = 500_000;

const MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

export function readXlsx(bytes: ParseBytes): XlsxWorkbook {
  const files = unzipXlsx(toUint8Array(bytes));
  const workbookXml = files["xl/workbook.xml"];
  if (!workbookXml)
    throw new XlsxReadError(
      "Excel 시트 정보를 찾지 못했어요. .xlsx 형식으로 다시 저장해 올려 주세요.",
    );

  const workbook = parseXml(workbookXml);
  const date1904 = attr(first(workbook, "workbookPr"), "date1904") === "1";
  const relTargets = readRelationships(files["xl/_rels/workbook.xml.rels"]);
  const sharedStrings = readSharedStrings(files["xl/sharedStrings.xml"]);
  const dateStyles = readDateStyles(files["xl/styles.xml"]);

  const sheets: XlsxSheet[] = [];
  let cellCount = 0;
  for (const sheetEl of elements(workbook, "sheet")) {
    const name = attr(sheetEl, "name") ?? `Sheet${sheets.length + 1}`;
    const relId = sheetEl.getAttributeNS(REL_NS, "id") || attr(sheetEl, "r:id");
    const target = relId ? relTargets.get(relId) : undefined;
    const path = target ? resolveTarget(target) : undefined;
    const sheetXml = path ? files[path] : undefined;
    if (!sheetXml) {
      sheets.push({ name, rows: new Map(), merges: [] });
      continue;
    }
    const sheet = readSheet(name, sheetXml, sharedStrings, dateStyles, date1904);
    for (const row of sheet.rows.values()) cellCount += row.size;
    if (cellCount > MAX_CELLS)
      throw new XlsxReadError(
        "Excel 파일의 셀이 너무 많아요. 필요한 시트만 남겨 다시 올려 주세요.",
      );
    sheets.push(sheet);
  }
  return { sheets };
}

/** Column letters for a 1-based column number (1 → A, 27 → AA). */
export function columnLetters(col: number): string {
  let n = col;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function cellText(sheet: XlsxSheet, row: number, col: number): string {
  return sheet.rows.get(row)?.get(col) ?? "";
}

/** The merge range containing the cell, if any. */
export function mergeAt(sheet: XlsxSheet, row: number, col: number): XlsxMerge | undefined {
  return sheet.merges.find(
    (m) => row >= m.start.row && row <= m.end.row && col >= m.start.col && col <= m.end.col,
  );
}

/** True for a merged cell that is not the top-left (master) cell of its range. */
export function isMergeChild(sheet: XlsxSheet, row: number, col: number): boolean {
  const merge = mergeAt(sheet, row, col);
  return !!merge && (merge.start.row !== row || merge.start.col !== col);
}

/** Cell text, falling back to the merge master's text for an empty merged child. */
export function resolvedCellText(sheet: XlsxSheet, row: number, col: number): string {
  const direct = cellText(sheet, row, col);
  if (direct) return direct;
  const merge = mergeAt(sheet, row, col);
  return merge ? cellText(sheet, merge.start.row, merge.start.col) : "";
}

/** Number of rows / columns that hold at least one value (ExcelJS "actual" counts). */
export function actualCounts(sheet: XlsxSheet): { rows: number; columns: number } {
  const columns = new Set<number>();
  for (const row of sheet.rows.values()) for (const col of row.keys()) columns.add(col);
  return { rows: sheet.rows.size, columns: columns.size };
}

export function lastRowNumber(sheet: XlsxSheet): number {
  let last = 0;
  for (const row of sheet.rows.keys()) if (row > last) last = row;
  for (const merge of sheet.merges) if (merge.end.row > last) last = merge.end.row;
  return last;
}

function unzipXlsx(bytes: Uint8Array): Unzipped {
  let total = 0;
  try {
    return unzipSync(bytes, {
      filter: (file) => {
        if (!/^(xl\/.*\.xml|xl\/_rels\/workbook\.xml\.rels)$/.test(file.name)) return false;
        if (file.originalSize > MAX_ENTRY_BYTES) {
          throw new XlsxReadError("Excel 파일이 너무 커요. 필요한 시트만 남겨 다시 올려 주세요.");
        }
        total += file.originalSize;
        if (total > MAX_TOTAL_BYTES) {
          throw new XlsxReadError("Excel 파일이 너무 커요. 필요한 시트만 남겨 다시 올려 주세요.");
        }
        return true;
      },
    });
  } catch (e) {
    if (e instanceof XlsxReadError) throw e;
    logServerError("[parsers.xlsx] unzip failed", e);
    throw new XlsxReadError("Excel 파일을 열지 못했어요. 파일이 손상되지 않았는지 확인해 주세요.", {
      cause: e,
    });
  }
}

function parseXml(data: Uint8Array): Element {
  const text = new TextDecoder("utf-8").decode(data);
  let doc: ReturnType<DOMParser["parseFromString"]>;
  try {
    doc = new DOMParser({
      onError: (level, message) => {
        if (level !== "fatalError") return;
        logServerError("[parsers.xlsx] XML parse failed", message);
        throw new XlsxReadError(
          "Excel 파일을 열지 못했어요. 파일이 손상되지 않았는지 확인해 주세요.",
        );
      },
    }).parseFromString(text, "text/xml");
  } catch (e) {
    if (e instanceof XlsxReadError) throw e;
    logServerError("[parsers.xlsx] XML parse failed", e);
    throw new XlsxReadError("Excel 파일을 열지 못했어요. 파일이 손상되지 않았는지 확인해 주세요.", {
      cause: e,
    });
  }
  if (!doc.documentElement)
    throw new XlsxReadError("Excel 파일을 열지 못했어요. 파일이 손상되지 않았는지 확인해 주세요.");
  return doc.documentElement;
}

function elements(root: Element, localName: string): Element[] {
  const byNs = root.getElementsByTagNameNS(MAIN_NS, localName);
  const list = byNs.length > 0 ? byNs : root.getElementsByTagName(localName);
  return Array.from({ length: list.length }, (_, i) => list.item(i) as Element);
}

function children(parent: Element, localName: string): Element[] {
  const out: Element[] = [];
  for (let node = parent.firstChild; node; node = node.nextSibling) {
    if (node.nodeType === 1 && (node as Element).localName === localName) out.push(node as Element);
  }
  return out;
}

function first(root: Element, localName: string): Element | undefined {
  return elements(root, localName)[0];
}

function attr(el: Element | undefined, name: string): string | undefined {
  if (!el) return undefined;
  const value = el.getAttribute(name);
  return value === null || value === "" ? undefined : value;
}

function textOf(el: Element | undefined): string {
  return el?.textContent ?? "";
}

function readRelationships(data: Uint8Array | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!data) return map;
  const root = parseXml(data);
  const list = root.getElementsByTagName("Relationship");
  for (let i = 0; i < list.length; i += 1) {
    const rel = list.item(i) as Element;
    const id = attr(rel, "Id");
    const target = attr(rel, "Target");
    if (id && target) map.set(id, target);
  }
  return map;
}

function resolveTarget(target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = ["xl"];
  for (const part of target.split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}

/** Plain text of a string item: `<t>` directly or concatenated rich-text runs. Phonetic runs are skipped. */
function stringItemText(si: Element): string {
  const direct = children(si, "t");
  if (direct.length > 0) return direct.map(textOf).join("");
  return children(si, "r")
    .map((run) => children(run, "t").map(textOf).join(""))
    .join("");
}

function readSharedStrings(data: Uint8Array | undefined): string[] {
  if (!data) return [];
  const root = parseXml(data);
  return children(root, "si").map(stringItemText);
}

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47]);

function isDateFormatCode(code: string): boolean {
  const cleaned = code
    .replace(/"[^"]*"/g, "")
    .replace(/\\./g, "")
    .replace(/\[[^\]]*\]/g, "");
  return /[ymdhs]/i.test(cleaned) && !/^[#0.,%\s]*$/.test(cleaned);
}

/** Indexes of cellXfs entries that format numbers as dates. */
function readDateStyles(data: Uint8Array | undefined): Set<number> {
  const result = new Set<number>();
  if (!data) return result;
  const root = parseXml(data);
  const customDate = new Set<number>();
  for (const fmt of elements(root, "numFmt")) {
    const id = Number(attr(fmt, "numFmtId"));
    if (Number.isFinite(id) && isDateFormatCode(attr(fmt, "formatCode") ?? "")) customDate.add(id);
  }
  const cellXfs = first(root, "cellXfs");
  if (!cellXfs) return result;
  children(cellXfs, "xf").forEach((xf, index) => {
    const id = Number(attr(xf, "numFmtId") ?? "0");
    if (BUILTIN_DATE_FORMATS.has(id) || customDate.has(id)) result.add(index);
  });
  return result;
}

function serialToIsoDate(serial: number, date1904: boolean): string | undefined {
  if (!Number.isFinite(serial)) return undefined;
  // Excel 1900 system counts the fictitious 1900-02-29, so the epoch is 1899-12-30.
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const date = new Date(epoch + Math.round(serial * 86_400_000));
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString().slice(0, 10);
}

function parseRef(ref: string): XlsxCellAddress | undefined {
  const match = /^\$?([A-Z]{1,3})\$?(\d+)$/i.exec(ref.trim());
  if (!match) return undefined;
  let col = 0;
  for (const ch of match[1].toUpperCase()) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { row: Number(match[2]), col };
}

function readSheet(
  name: string,
  data: Uint8Array,
  sharedStrings: string[],
  dateStyles: Set<number>,
  date1904: boolean,
): XlsxSheet {
  const root = parseXml(data);
  const rows = new Map<number, Map<number, string>>();
  const sheetData = first(root, "sheetData");
  let implicitRow = 0;
  for (const rowEl of sheetData ? children(sheetData, "row") : []) {
    const rowNumber = Number(attr(rowEl, "r")) || implicitRow + 1;
    implicitRow = rowNumber;
    let implicitCol = 0;
    for (const cellEl of children(rowEl, "c")) {
      const address = parseRef(attr(cellEl, "r") ?? "");
      const col = address?.col ?? implicitCol + 1;
      implicitCol = col;
      const text = cellValue(cellEl, sharedStrings, dateStyles, date1904).trim();
      if (!text) continue;
      let row = rows.get(rowNumber);
      if (!row) {
        row = new Map();
        rows.set(rowNumber, row);
      }
      row.set(col, text);
    }
  }

  const merges: XlsxMerge[] = [];
  for (const mergeEl of elements(root, "mergeCell")) {
    const ref = attr(mergeEl, "ref");
    if (!ref) continue;
    const [a, b] = ref.split(":");
    const start = parseRef(a);
    const end = parseRef(b ?? a);
    if (start && end) merges.push({ ref, start, end });
  }

  return { name, rows, merges };
}

function cellValue(
  cell: Element,
  sharedStrings: string[],
  dateStyles: Set<number>,
  date1904: boolean,
): string {
  const type = attr(cell, "t") ?? "n";
  const raw = textOf(children(cell, "v")[0]);
  switch (type) {
    case "s":
      return sharedStrings[Number(raw)] ?? "";
    case "inlineStr": {
      const is = children(cell, "is")[0];
      return is ? stringItemText(is) : raw;
    }
    case "b":
      return raw === "1" ? "true" : raw === "0" ? "false" : raw;
    case "str":
    case "e":
    case "d":
      return raw;
    default: {
      if (raw === "") return "";
      const style = Number(attr(cell, "s") ?? "0");
      if (dateStyles.has(style)) return serialToIsoDate(Number(raw), date1904) ?? raw;
      return raw;
    }
  }
}
