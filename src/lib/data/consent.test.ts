import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
  maybeSingle: vi.fn(),
  upsert: vi.fn(),
  getCurrentUser: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mocks.maybeSingle }) }) }),
      upsert: mocks.upsert,
    }),
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ getCurrentUser: mocks.getCurrentUser }));

import { CONSENT_VERSION } from "@/lib/legal";
import { ensureConsent } from "./consent";

describe("ensureConsent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.upsert.mockResolvedValue({ error: null });
  });

  it("passes users who agreed to the current version", async () => {
    mocks.maybeSingle.mockResolvedValue({
      data: { consent_version: CONSENT_VERSION },
      error: null,
    });
    await expect(ensureConsent("u")).resolves.toBe("ok");
  });

  it("records the sign-up checkboxes from user metadata", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    mocks.getCurrentUser.mockResolvedValue({
      id: "u",
      user_metadata: {
        consent_version: CONSENT_VERSION,
        terms_agreed: true,
        privacy_agreed: true,
        age_14_or_older: true,
      },
    });
    await expect(ensureConsent("u")).resolves.toBe("ok");
    expect(mocks.upsert).toHaveBeenCalledOnce();
  });

  it("asks again after a version change or without metadata", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    mocks.getCurrentUser.mockResolvedValue({ id: "u", user_metadata: {} });
    await expect(ensureConsent("u")).resolves.toBe("required");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  it("fails closed when the lookup fails", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: { message: "relation missing" } });
    await expect(ensureConsent("u")).resolves.toBe("required");
  });

  it("asks again when saving the sign-up agreement fails", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    mocks.upsert.mockResolvedValue({ error: { message: "down" } });
    mocks.getCurrentUser.mockResolvedValue({
      id: "u",
      user_metadata: {
        consent_version: CONSENT_VERSION,
        terms_agreed: true,
        privacy_agreed: true,
        age_14_or_older: true,
      },
    });
    await expect(ensureConsent("u")).resolves.toBe("required");
  });
});
