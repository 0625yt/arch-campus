import { strToU8, zipSync } from "fflate";
import { columnLetters } from "./xlsx-reader";

/**
 * Test-only XLSX builder. Writes the minimal OOXML parts the reader needs so
 * parser tests don't depend on a spreadsheet-writing library.
 */

export type FixtureCell =
  | string
  | number
  | boolean
  | null
  | { rich: string[] }
  | { formula: string; result: string | number }
  | { error: string }
  | { date: string }
  | { inline: string };

export interface FixtureSheet {
  name: string;
  /** Rows from row 1; `null`/"" cells are left empty. */
  rows?: FixtureCell[][];
  /** Explicit cells by reference, e.g. { B2: "자료구조" }. Applied after `rows`. */
  cells?: Record<string, FixtureCell>;
  merges?: string[];
}

const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function refToRowCol(ref: string): [number, number] {
  const match = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!match) throw new Error(`bad ref ${ref}`);
  let col = 0;
  for (const ch of match[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  return [Number(match[2]), col];
}

function dateSerial(iso: string): number {
  return (Date.parse(`${iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000;
}

export function buildXlsx(sheets: FixtureSheet[], opts: { date1904?: boolean } = {}): Uint8Array {
  const shared: string[] = [];
  const sharedIndex = (text: string): number => {
    const found = shared.indexOf(text);
    if (found !== -1) return found;
    shared.push(text);
    return shared.length - 1;
  };
  const richShared: string[] = [];

  const files: Record<string, Uint8Array> = {};
  sheets.forEach((sheet, index) => {
    const grid = new Map<number, Map<number, FixtureCell>>();
    const put = (row: number, col: number, cell: FixtureCell) => {
      if (cell === null || cell === "") return;
      if (!grid.has(row)) grid.set(row, new Map());
      grid.get(row)?.set(col, cell);
    };
    sheet.rows?.forEach((cells, r) => {
      cells.forEach((cell, c) => {
        put(r + 1, c + 1, cell);
      });
    });
    for (const [ref, cell] of Object.entries(sheet.cells ?? {})) put(...refToRowCol(ref), cell);

    const rowXml = [...grid.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([row, cols]) => {
        const cellXml = [...cols.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([col, cell]) => {
            const r = `${columnLetters(col)}${row}`;
            if (typeof cell === "string")
              return `<c r="${r}" t="s"><v>${sharedIndex(cell)}</v></c>`;
            if (typeof cell === "number") return `<c r="${r}"><v>${cell}</v></c>`;
            if (typeof cell === "boolean") return `<c r="${r}" t="b"><v>${cell ? 1 : 0}</v></c>`;
            if (cell && "rich" in cell) {
              const runs = cell.rich.map((t) => `<r><t xml:space="preserve">${esc(t)}</t></r>`);
              richShared.push(`<si>${runs.join("")}</si>`);
              return `<c r="${r}" t="s"><v>RICH${richShared.length - 1}</v></c>`;
            }
            if (cell && "formula" in cell) {
              const isText = typeof cell.result === "string";
              return `<c r="${r}"${isText ? ' t="str"' : ""}><f>${esc(cell.formula)}</f><v>${esc(String(cell.result))}</v></c>`;
            }
            if (cell && "error" in cell) return `<c r="${r}" t="e"><v>${esc(cell.error)}</v></c>`;
            if (cell && "date" in cell)
              return `<c r="${r}" s="1"><v>${dateSerial(cell.date)}</v></c>`;
            if (cell && "inline" in cell) {
              return `<c r="${r}" t="inlineStr"><is><t>${esc(cell.inline)}</t></is></c>`;
            }
            return "";
          })
          .join("");
        return `<row r="${row}">${cellXml}</row>`;
      })
      .join("");
    const merges = sheet.merges?.length
      ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>`
      : "";
    files[`xl/worksheets/sheet${index + 1}.xml`] = strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${NS}"><sheetData>${rowXml}</sheetData>${merges}</worksheet>`,
    );
  });

  // Rich strings are appended after plain shared strings; patch their indexes.
  const richOffset = shared.length;
  for (const [path, data] of Object.entries(files)) {
    const xml = new TextDecoder()
      .decode(data)
      .replace(/RICH(\d+)/g, (_, i) => String(richOffset + Number(i)));
    files[path] = strToU8(xml);
  }

  const sharedXml = [
    ...shared.map((t) => `<si><t xml:space="preserve">${esc(t)}</t></si>`),
    ...richShared,
  ];
  files["xl/sharedStrings.xml"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="${NS}" count="${sharedXml.length}" uniqueCount="${sharedXml.length}">${sharedXml.join("")}</sst>`,
  );
  files["xl/styles.xml"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="${NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>`,
  );
  files["xl/workbook.xml"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="${NS}" xmlns:r="${REL}"><workbookPr${opts.date1904 ? ' date1904="1"' : ""}/><sheets>${sheets
      .map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join("")}</sheets></workbook>`,
  );
  files["xl/_rels/workbook.xml.rels"] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join("")}</Relationships>`,
  );
  files["[Content_Types].xml"] = strToU8(
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
  );
  return zipSync(files);
}
