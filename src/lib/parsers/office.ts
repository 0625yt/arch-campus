import mammoth from "mammoth";
import { parseOffice } from "officeparser";
import { logServerError } from "@/lib/server-log";
import { type ParsedDocument, type ParseInput, ParserRejectedError, toUint8Array } from "./types";
import { isMergeChild, readXlsx } from "./xlsx-reader";

export async function parseDocx(input: ParseInput): Promise<ParsedDocument> {
  const bytes = toUint8Array(input.bytes);
  if (bytes.byteLength === 0) throw new ParserRejectedError("빈 docx", "empty");
  const buffer: Buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) as Buffer;
  const result = await mammoth.extractRawText({ buffer });
  const rawWarnings = result.messages.filter((m) => m.type === "warning").map((m) => m.message);
  if (rawWarnings.length)
    logServerError("[parsers.docx] mammoth warnings", rawWarnings.slice(0, 5));
  // mammoth writes its warnings in English; students get one Korean note instead.
  const warnings = rawWarnings.length ? ["일부 서식은 읽지 못해 본문 위주로 가져왔어요."] : [];
  return {
    text: result.value,
    mimeType:
      input.mimeType ?? "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    source: "docx",
    warnings,
  };
}

export async function parseXlsx(input: ParseInput): Promise<ParsedDocument> {
  const bytes = toUint8Array(input.bytes);
  if (bytes.byteLength === 0) throw new ParserRejectedError("빈 xlsx", "empty");

  const workbook = readXlsx(bytes);
  const sheetTexts: string[] = [];
  for (const sheet of workbook.sheets) {
    const lines: string[] = [`# ${sheet.name}`];
    for (const rowNumber of [...sheet.rows.keys()].sort((x, y) => x - y)) {
      const cells = [...(sheet.rows.get(rowNumber) ?? new Map<number, string>()).entries()]
        .filter(([col]) => !isMergeChild(sheet, rowNumber, col))
        .sort((x, y) => x[0] - y[0])
        .map(([, text]) => text);
      if (cells.length > 0) lines.push(cells.join(" | "));
    }
    sheetTexts.push(lines.join("\n"));
  }

  return {
    text: sheetTexts.join("\n\n"),
    mimeType: input.mimeType ?? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    source: "xlsx",
    warnings: [],
  };
}

export async function parsePptx(input: ParseInput): Promise<ParsedDocument> {
  const bytes = toUint8Array(input.bytes);
  if (bytes.byteLength === 0) throw new ParserRejectedError("빈 pptx", "empty");
  const buffer: Buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) as Buffer;
  const ast = await parseOffice(buffer, { includeRawContent: false });
  const text = (await ast.to("text")).value;
  return {
    text,
    mimeType:
      input.mimeType ?? "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    source: "pptx",
    warnings: [],
  };
}
