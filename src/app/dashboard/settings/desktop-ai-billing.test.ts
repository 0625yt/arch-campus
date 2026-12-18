import { describe, expect, it } from "vitest";
import { billingSource } from "./desktop-ai";

describe("billingSource", () => {
  it("names the plan for a subscription login", () => {
    expect(billingSource("claude", "claude.ai")).toBe("내 Claude 요금제");
    expect(billingSource("codex", "chatgpt")).toBe("내 ChatGPT 요금제");
  });

  it("warns that an API key or Console login is billed per use", () => {
    expect(billingSource("claude", "api_key")).toContain("API 키(쓴 만큼 요금)");
    expect(billingSource("claude", "console")).toContain("Anthropic API 키");
    expect(billingSource("codex", "api_key")).toBe("내 OpenAI API 키(쓴 만큼 요금)");
  });

  it("keeps the Gemini key label", () => {
    expect(billingSource("gemini", "api_key")).toBe("내 Gemini API 키");
  });
});
