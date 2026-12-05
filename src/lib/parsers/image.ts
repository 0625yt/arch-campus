import { generateWithFile } from "../claude";
import { type ParsedDocument, type ParseInput, ParserRejectedError, toUint8Array } from "./types";

const OCR_PROMPT = `이 이미지에 적힌 글을 그대로 옮겨 적어요. 한국어/영어/수식 모두 보이는 대로. 표는 같은 행·열의 값만 묶고 숫자와 단위, 소수점을 그대로 옮긴다. 일부가 가려져 읽을 수 없으면 보이는 문자열까지만 옮긴다.
- 표는 마크다운 표로
- 손글씨가 흐려 못 읽는 부분은 [unreadable]로 표시
- 설명·요약 X. 글자만 옮겨요
- 이미지에 글이 거의 없으면 빈 출력`;

export async function parseImage(input: ParseInput): Promise<ParsedDocument> {
  const bytes = toUint8Array(input.bytes);
  if (bytes.byteLength === 0) throw new ParserRejectedError("빈 이미지", "empty");

  const mimeType = input.mimeType ?? guessImageMime(input.filename);
  if (!mimeType.startsWith("image/")) {
    throw new ParserRejectedError(`이미지 형식이 아니에요: ${mimeType}`, "unsupported");
  }

  const result = await generateWithFile({
    tool: "pdf-ocr",
    rulePrompt: OCR_PROMPT,
    dynamicContext: "",
    fileBytes: bytes,
    mediaType: mimeType,
    userText: "이미지의 글자를 원문 그대로 옮겨주세요.",
    maxTokens: 4096,
    temperature: 0.1,
  });
  await input.onUsage?.(result);
  if (result.finishReason === "length" || result.finishReason === "error") {
    throw new ParserRejectedError(
      "이미지의 글자가 너무 많아 끝까지 읽지 못했어요. 나누어 올려주세요.",
      "extraction-failed",
    );
  }

  return {
    text: result.text.trim(),
    mimeType,
    source: "image",
    warnings: result.text.trim().length === 0 ? ["글자가 검출되지 않았어요"] : [],
  };
}

function guessImageMime(filename: string): string {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  switch (ext) {
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    case "heic":
      return "image/heic";
    default:
      return "application/octet-stream";
  }
}
