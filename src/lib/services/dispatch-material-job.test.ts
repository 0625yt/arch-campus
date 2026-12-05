import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchMaterialJob } from "./dispatch-material-job";

const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_URL", "fixture.vercel.app");
  vi.stubEnv("JOB_WORKER_SECRET", "fixture".repeat(8));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("independent material job dispatch", () => {
  it("only acknowledges an authenticated scheduled job", async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ok: true, resumed: 1 }) });
    expect(await dispatchMaterialJob({ ownerId: "owner", jobId: "job" })).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://fixture.vercel.app/api/internal/material-jobs/recover",
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ ownerId: "owner", jobId: "job" });
  });
  it.each([{ ok: false }, { ok: true, json: async () => ({ ok: true, resumed: 0 }) }])(
    "keeps inline fallback available when no job was scheduled",
    async (response) => {
      fetchMock.mockResolvedValue(response);
      expect(await dispatchMaterialJob({ ownerId: "owner", jobId: "job" })).toBe(false);
    },
  );
  it("does not make external requests from a local test server", async () => {
    vi.stubEnv("VERCEL", "");
    expect(await dispatchMaterialJob({ ownerId: "owner", jobId: "job" })).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("falls back safely after a network timeout", async () => {
    fetchMock.mockRejectedValue(new Error("timeout"));
    expect(await dispatchMaterialJob({ ownerId: "owner", jobId: "job" })).toBe(false);
  });
});
