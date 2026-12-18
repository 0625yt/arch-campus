import { describe, expect, it } from "vitest";
import { billingSource } from "./desktop-ai";

// authMethod values are what `claude auth status` / `codex login status` report.
describe("billingSource", () => {
  it("names the plan only for a subscription login", () => {
    expect(billingSource("claude", "claude.ai")).toBe("내 Claude 요금제");
    expect(billingSource("codex", "chatgpt")).toBe("내 ChatGPT 요금제");
  });

  it("says an environment API key is billed per use", () => {
    expect(billingSource("claude", "api_key", "ANTHROPIC_API_KEY")).toBe(
      "내 Anthropic API 키(쓴 만큼 요금)",
    );
    expect(billingSource("codex", "api_key")).toBe("내 OpenAI API 키(쓴 만큼 요금)");
  });

  it("does not claim a payer when the sign-in could be either", () => {
    // OAuth tokens can belong to a Console (API billed) profile; third_party is Bedrock/Vertex.
    for (const method of ["oauth_token", "third_party", "other"]) {
      expect(billingSource("claude", method)).toBe("내 Claude 계정(요금제 또는 API 사용료)");
    }
    expect(billingSource("codex", "other")).toBe("내 ChatGPT 계정(요금제 또는 API 사용료)");
    // A settings apiKeyHelper is ignored by our runs (--setting-sources "").
    expect(billingSource("claude", "api_key", "apiKeyHelper")).toBe(
      "내 Claude 계정(요금제 또는 API 사용료)",
    );
  });

  it("keeps the Gemini key label", () => {
    expect(billingSource("gemini", "api_key")).toBe("내 Gemini API 키");
  });
});
