import type { GenerateResult } from "../claude";

export interface ParsedDocument {
  text: string;
  pageCount?: number;
  mimeType: string;
  source: "pdf" | "docx" | "xlsx" | "pptx" | "image" | "txt" | "rejected";
  warnings: string[];
}

export type ParseBytes = ArrayBuffer | Uint8Array;

export interface ParseInput {
  bytes: ParseBytes;
  filename: string;
  mimeType?: string;
  /** Server-authenticated owner, never copied from a client request body. */
  ownerId?: string;
  onUsage?: (result: GenerateResult) => Promise<void>;
  /**
   * PDF only: a page-by-page transcription the student's own AI made on their
   * computer (desktop app). Used in place of server OCR only when every page is
   * present and readable; otherwise the server reads the PDF as usual.
   */
  localTranscript?: string;
}

export class ParserRejectedError extends Error {
  constructor(
    message: string,
    public readonly reason:
      | "unsupported"
      | "too-large"
      | "corrupted"
      | "empty"
      | "extraction-failed",
  ) {
    super(message);
    this.name = "ParserRejectedError";
  }
}

export const MAX_PARSE_BYTES = 60 * 1024 * 1024;

export function toUint8Array(input: ParseBytes): Uint8Array {
  if (input instanceof Uint8Array) return input;
  return new Uint8Array(input);
}

export class ExtractionUsageError extends Error {}
