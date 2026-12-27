import { APICallError } from "ai";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: () => ({}) }));

import {
  AiCallsDisabledError,
  ProviderBillingError,
  ProviderCooldownError,
} from "@/lib/llm-efficiency";
import { rejectedBeforeBilling } from "./lecture-recording";

const apiError = (statusCode: number) =>
  new APICallError({
    message: "Request contains an invalid argument.",
    url: "https://generativelanguage.googleapis.com",
    requestBodyValues: {},
    statusCode,
  });

describe("rejectedBeforeBilling", () => {
  it("treats provider 4xx and our own blocks as unbilled", () => {
    expect(rejectedBeforeBilling(apiError(400))).toBe(true);
    expect(rejectedBeforeBilling(apiError(429))).toBe(true);
    expect(rejectedBeforeBilling(new ProviderCooldownError(30))).toBe(true);
    expect(rejectedBeforeBilling(new AiCallsDisabledError())).toBe(true);
    expect(rejectedBeforeBilling(new ProviderBillingError("google", "credits"))).toBe(true);
    expect(rejectedBeforeBilling(new Error("Gemini Transcribe HTTP 403"))).toBe(true);
  });

  it("counts timeouts and 5xx as possibly billed", () => {
    expect(rejectedBeforeBilling(apiError(500))).toBe(false);
    expect(rejectedBeforeBilling(new Error("The operation was aborted due to timeout"))).toBe(
      false,
    );
  });
});
