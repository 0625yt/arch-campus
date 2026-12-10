import { describe, expect, it } from "vitest";
import { clientErrorMessage } from "./client-error";

describe("clientErrorMessage", () => {
  it("keeps the Korean message an API route sent", () => {
    expect(clientErrorMessage(new Error("자료를 찾지 못했어요."), "다시 시도해 주세요.")).toBe(
      "자료를 찾지 못했어요.",
    );
  });

  it("replaces English browser errors with the fallback", () => {
    expect(clientErrorMessage(new TypeError("Failed to fetch"), "연결이 끊겼어요.")).toBe(
      "연결이 끊겼어요.",
    );
    expect(
      clientErrorMessage(
        new SyntaxError("Failed to execute 'json' on 'Response': Unexpected end of JSON input"),
        "연결이 끊겼어요.",
      ),
    ).toBe("연결이 끊겼어요.");
  });

  it("uses the fallback for non-errors and empty messages", () => {
    expect(clientErrorMessage("boom", "다시 시도해 주세요.")).toBe("다시 시도해 주세요.");
    expect(clientErrorMessage(new Error("  "), "다시 시도해 주세요.")).toBe("다시 시도해 주세요.");
  });
});
