import { describe, expect, it } from "vitest";
import { isStudentFacing, studentMessage } from "./student-error";

const FALLBACK = "잠시 후 다시 시도해 주세요.";

describe("studentMessage", () => {
  it("keeps Korean messages written for students", () => {
    expect(studentMessage(new Error("로그인이 필요해요"), FALLBACK)).toBe("로그인이 필요해요");
    expect(studentMessage("PDF 파일만 올릴 수 있어요.", FALLBACK)).toBe(
      "PDF 파일만 올릴 수 있어요.",
    );
    expect(studentMessage({ message: "AI 기능을 잠시 쓸 수 없어요." }, FALLBACK)).toBe(
      "AI 기능을 잠시 쓸 수 없어요.",
    );
  });

  it("drops raw database, storage and validation text", () => {
    expect(
      studentMessage(
        { message: 'duplicate key value violates unique constraint "events_pkey"' },
        FALLBACK,
      ),
    ).toBe(FALLBACK);
    expect(
      studentMessage(new Error("삭제 실패: permission denied for table events"), FALLBACK),
    ).toBe(FALLBACK);
    expect(
      studentMessage(
        new Error('입력 검증 실패: [{"code":"too_small","path":["title"]}]'),
        FALLBACK,
      ),
    ).toBe(FALLBACK);
    expect(studentMessage(new Error("원본 파일 읽기 실패 · Object not found"), FALLBACK)).toBe(
      FALLBACK,
    );
  });

  it("drops a short English cause behind a Korean prefix", () => {
    expect(
      studentMessage("원본 파일 읽기 실패 · Storage download 실패: Invalid JWT", FALLBACK),
    ).toBe(FALLBACK);
    expect(studentMessage("저장 실패: permission denied", FALLBACK)).toBe(FALLBACK);
  });

  it("keeps file names in a Korean message", () => {
    const merge =
      "lecture-notes.pdf: PDF를 합치지 못했어요. 파일이 손상되지 않았는지 확인해 주세요.";
    expect(studentMessage(merge, FALLBACK)).toBe(merge);
    const spaced = `lecture notes.pdf${merge.slice("lecture-notes.pdf".length)}`;
    expect(studentMessage(spaced, FALLBACK)).toBe(spaced);
    expect(studentMessage("finance.pdf를 읽지 못했어요.", FALLBACK)).toBe(
      "finance.pdf를 읽지 못했어요.",
    );
  });

  it("keeps a Korean sentence in front of a raw cause", () => {
    expect(
      studentMessage(
        new Error('녹음 목록을 불러오지 못했어요: relation "x" does not exist'),
        FALLBACK,
      ),
    ).toBe("녹음 목록을 불러오지 못했어요.");
  });

  it("gives specific hints for common raw causes", () => {
    expect(studentMessage(new Error("Request Entity Too Large"), FALLBACK)).toContain("너무 커서");
    expect(studentMessage(new Error("429 Too Many Requests"), FALLBACK)).toContain("1분 뒤");
    expect(studentMessage(new Error("The operation was aborted"), FALLBACK)).toContain(
      "오래 걸렸어요",
    );
    expect(studentMessage(new TypeError("fetch failed"), FALLBACK)).toContain("연결이");
    expect(studentMessage(new TypeError("fetch failed"), FALLBACK, { hints: false })).toBe(
      FALLBACK,
    );
  });

  it("uses the fallback for empty, non-error and very long input", () => {
    expect(studentMessage(undefined, FALLBACK)).toBe(FALLBACK);
    expect(studentMessage(new Error("  "), FALLBACK)).toBe(FALLBACK);
    expect(studentMessage("가".repeat(301), FALLBACK)).toBe(FALLBACK);
  });
});

describe("isStudentFacing", () => {
  it("allows short Latin tokens inside Korean text", () => {
    expect(isStudentFacing("PDF나 DOCX 파일로 다시 올려 주세요.")).toBe(true);
    expect(isStudentFacing("Gemini AI 연결이 잠시 끊겼어요.")).toBe(true);
    expect(isStudentFacing("4MB 이하의 PDF, DOCX, PPTX, TXT 파일을 첨부해 주세요.")).toBe(true);
    expect(isStudentFacing("ChatGPT 연결을 확인하지 못했어요.")).toBe(true);
  });
});
