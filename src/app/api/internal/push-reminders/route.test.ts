import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  config: vi.fn(),
  dispatch: vi.fn(),
  digest: vi.fn(),
  purge: vi.fn(),
  cleanup: vi.fn(),
}));
vi.mock("@/lib/push", () => ({ getPushConfig: mocks.config }));
vi.mock("@/lib/services/push-reminders", () => ({ dispatchPushReminders: mocks.dispatch }));
vi.mock("@/lib/services/daily-digest", () => ({ dispatchDailyDigests: mocks.digest }));
vi.mock("@/lib/data/lecture-recordings", () => ({
  purgeExpiredLectureAudioForAllOwners: mocks.purge,
}));
vi.mock("@/lib/services/unused-files", () => ({ removeUnusedMaterialFiles: mocks.cleanup }));

import { GET, POST } from "./route";

const secret = "s".repeat(32);
const request = (token = secret, body: unknown = {}) =>
  new Request("http://localhost/api/internal/push-reminders", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
describe("scheduled reminder worker", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("PUSH_WORKER_SECRET", secret);
    mocks.config.mockReturnValue({ publicKey: "key" });
    mocks.dispatch.mockResolvedValue({ sent: 1, retried: 0, closed: 0 });
    mocks.digest.mockResolvedValue({ sent: 0, skipped: 1, retried: 0, closed: 0 });
    // resetAllMocks clears this too; the route purges on minutes ending in 7.
    mocks.purge.mockResolvedValue(0);
    mocks.cleanup.mockResolvedValue(0);
  });
  afterEach(() => vi.unstubAllEnvs());
  it("rejects missing configuration and bad worker credentials without claiming deliveries", async () => {
    vi.stubEnv("PUSH_WORKER_SECRET", "");
    expect((await POST(request())).status).toBe(503);
    vi.stubEnv("PUSH_WORKER_SECRET", secret);
    expect((await POST(request("bad"))).status).toBe(401);
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });
  it("checks readiness without sending notifications", async () => {
    expect((await GET(request())).status).toBe(200);
    expect(mocks.dispatch).not.toHaveBeenCalled();
    mocks.config.mockReturnValue(null);
    expect((await POST(request())).status).toBe(503);
  });
  it("rejects unbounded input and awaits the bounded dispatch result", async () => {
    expect((await POST(request(secret, { limit: 1000 }))).status).toBe(400);
    expect(await (await POST(request())).json()).toEqual({
      ok: true,
      sent: 1,
      retried: 0,
      closed: 0,
      digest: { sent: 0, skipped: 1, retried: 0, closed: 0 },
    });
    expect(mocks.dispatch).toHaveBeenCalledWith(undefined);
  });
  it("keeps reminder results when the morning digest fails", async () => {
    mocks.digest.mockRejectedValue(new Error("down"));
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, sent: 1, digest: null });
  });
  it("still answers when the lecture audio purge runs (minutes ending in 7)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-13T05:07:00Z"));
    try {
      const response = await POST(request());
      expect(response.status).toBe(200);
      expect(mocks.purge).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
  it("cleans unused files once an hour, and a failure does not hide reminder results", async () => {
    mocks.cleanup.mockRejectedValue(new Error("down"));
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-13T05:22:00Z"));
      await POST(request());
      expect(mocks.cleanup).not.toHaveBeenCalled();
      vi.setSystemTime(new Date("2026-12-13T05:23:00Z"));
      expect((await POST(request())).status).toBe(200);
      expect(mocks.cleanup).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });
});
