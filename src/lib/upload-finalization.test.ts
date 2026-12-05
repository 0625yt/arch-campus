import { afterEach, expect, it, vi } from "vitest";
import { finalizeUploadedMaterial } from "./upload-finalization";

afterEach(() => vi.unstubAllGlobals());
const ok = () => new Response(JSON.stringify({ ok: true, materialId: "same" }));
it("retries a lost response using the exact same registration ID and payload", async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce(ok());
  vi.stubGlobal("fetch", fetch);
  const wait = vi.fn();
  const response = await finalizeUploadedMaterial(
    "/api/materials/finalize",
    { materialId: "same" },
    wait,
  );
  expect((await response.json()).materialId).toBe("same");
  expect(fetch.mock.calls[0]).toEqual(fetch.mock.calls[1]);
  expect(wait.mock.lastCall).toEqual([null]);
});
it("respects a short server rate limit before continuing the same file", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ retryAfterSec: 1 }), { status: 429 }))
    .mockResolvedValueOnce(ok());
  vi.stubGlobal("fetch", fetch);
  const wait = vi.fn();
  expect((await finalizeUploadedMaterial("/api/materials/finalize", {}, wait)).ok).toBe(true);
  expect(wait.mock.calls[0][0]).toContain("1초 후");
  expect(fetch).toHaveBeenCalledTimes(2);
});
it("does not silently retry validation failures or hour-long limits", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response("{}", { status: 422 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ retryAfterSec: 3600 }), { status: 429 }));
  vi.stubGlobal("fetch", fetch);
  expect((await finalizeUploadedMaterial("/api/materials/finalize", {}, vi.fn())).status).toBe(422);
  expect((await finalizeUploadedMaterial("/api/materials/finalize", {}, vi.fn())).status).toBe(429);
  expect(fetch).toHaveBeenCalledTimes(2);
});
it("bounds repeated network failures and gives an actionable registration message", async () => {
  const fetch = vi.fn().mockRejectedValue(new TypeError("offline"));
  vi.stubGlobal("fetch", fetch);
  await expect(
    finalizeUploadedMaterial("/api/materials/finalize-merged", {}, vi.fn()),
  ).rejects.toThrow("자료 목록을 확인");
  expect(fetch).toHaveBeenCalledTimes(3);
});
