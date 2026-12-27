import { describe, expect, it } from "vitest";
import { safeAuthRedirect, withNext } from "./auth-redirect";

describe("authentication return paths", () => {
  it.each([
    undefined,
    null,
    "",
    "https://example.com",
    "//example.com",
    "javascript:alert(1)",
    "/\\example.com",
    "/%5cexample.com",
    "/%2fexample.com",
    "/\n/example.com",
    "/%0a/example.com",
    "/%broken",
  ])("rejects unsafe destination %s", (value) => {
    expect(safeAuthRedirect(value)).toBe("/dashboard");
  });
  it.each([
    "/",
    "/dashboard/study",
    "/dashboard/calendar?view=week#today",
    "/dashboard/study/%EA%B3%BC%EB%AA%A9",
  ])("preserves app destination %s", (value) => {
    expect(safeAuthRedirect(value)).toBe(value);
  });
});

it("carries the page a new student wanted behind consent and onboarding", () => {
  expect(withNext("/onboarding", "/dashboard")).toBe("/onboarding");
  const consent = withNext("/consent", withNext("/onboarding", "/plans?from=home"));
  const afterConsent = safeAuthRedirect(new URL(consent, "https://a.b").searchParams.get("next"));
  expect(afterConsent).toBe("/onboarding?next=%2Fplans%3Ffrom%3Dhome");
  expect(new URL(afterConsent, "https://a.b").searchParams.get("next")).toBe("/plans?from=home");
});
