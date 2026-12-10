import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getOwnerId: vi.fn(), recordConsent: vi.fn() }));

vi.mock("@/lib/auth", () => ({
  getOwnerId: mocks.getOwnerId,
  UnauthorizedError: class UnauthorizedError extends Error {},
}));
vi.mock("@/lib/data/consent", () => ({ recordConsent: mocks.recordConsent }));

import { CONSENT_VERSION } from "@/lib/legal";
import { POST } from "./route";

const post = (body: unknown) =>
  POST(
    new Request("http://localhost/api/consent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );

describe("POST /api/consent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOwnerId.mockResolvedValue("user-1");
    mocks.recordConsent.mockResolvedValue(undefined);
  });

  it("records consent when every required item is agreed", async () => {
    const res = await post({
      version: CONSENT_VERSION,
      terms: true,
      privacy: true,
      age14: true,
      expectedUserId: "user-1",
    });
    expect(res.status).toBe(200);
    expect(mocks.recordConsent).toHaveBeenCalledWith("user-1");
  });

  it("rejects a missing age confirmation or a stale version", async () => {
    expect((await post({ version: CONSENT_VERSION, terms: true, privacy: true })).status).toBe(400);
    expect(
      (await post({ version: "2000-01-01", terms: true, privacy: true, age14: true })).status,
    ).toBe(400);
    expect(mocks.recordConsent).not.toHaveBeenCalled();
  });

  it("refuses when the session switched to another account", async () => {
    const res = await post({
      version: CONSENT_VERSION,
      terms: true,
      privacy: true,
      age14: true,
      expectedUserId: "user-2",
    });
    expect(res.status).toBe(409);
    expect(mocks.recordConsent).not.toHaveBeenCalled();
  });
});
