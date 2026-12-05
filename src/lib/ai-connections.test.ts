import { describe, expect, it } from "vitest";
import { AI_PROVIDERS, type AiProvider, aiProviderStatus } from "./ai-connections";

const openai = AI_PROVIDERS.find(({ id }) => id === "openai") as AiProvider;

describe("aiProviderStatus", () => {
  it("stays pending while the login route is not built, even with the flag on", () => {
    expect(aiProviderStatus(openai, { AI_CONNECT_OPENAI: "1" })).toBe("pending");
  });

  it("needs both the login route and the flag", () => {
    const built = { ...openai, loginPath: "/api/ai-connections/openai/start" };
    expect(aiProviderStatus(built, {})).toBe("pending");
    expect(aiProviderStatus(built, { AI_CONNECT_OPENAI: "1" })).toBe("available");
  });

  it("lists each provider once with its own flag", () => {
    const ids = AI_PROVIDERS.map(({ id }) => id);
    const flags = AI_PROVIDERS.map(({ envFlag }) => envFlag);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(flags).size).toBe(flags.length);
  });
});
