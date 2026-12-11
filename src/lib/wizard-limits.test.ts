import { describe, expect, it } from "vitest";
import { AI_DRAFT_NOTICE, WIZARD_DRAFT_NOTICE } from "./wizard-limits";

describe("WIZARD_DRAFT_NOTICE", () => {
  it("keeps every part of the CLAUDE.md §4 warning", () => {
    expect(WIZARD_DRAFT_NOTICE).toContain("AI 초안");
    expect(WIZARD_DRAFT_NOTICE).toContain("본인 표현으로 다시 쓰지 않으면");
    expect(WIZARD_DRAFT_NOTICE).toContain("AI 탐지·표절 검사");
    expect(WIZARD_DRAFT_NOTICE).toContain("부정행위");
    expect(WIZARD_DRAFT_NOTICE).not.toContain("잡힙니다");
    expect(WIZARD_DRAFT_NOTICE).toContain("제출 책임은 본인");
  });

  it("is built from the same parts the on-screen banner shows", () => {
    for (const part of Object.values(AI_DRAFT_NOTICE)) {
      expect(WIZARD_DRAFT_NOTICE).toContain(part);
    }
  });
});
