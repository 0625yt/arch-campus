import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  claim: vi.fn(),
  enqueue: vi.fn(),
  active: vi.fn(),
  release: vi.fn(),
}));
vi.mock("@/lib/plan-quota", () => ({ claimPlanUsage: mocks.claim }));
vi.mock("@/lib/data/jobs", () => ({ enqueueJob: mocks.enqueue, findActiveJob: mocks.active }));

import { enqueueMeteredJob } from "./metered-jobs";

const job = { ownerId: "owner", materialId: "material", tool: "quiz" as const };
const refused = { ok: false, status: 429 };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.claim.mockResolvedValue({ ok: true, claim: { release: mocks.release } });
  mocks.active.mockResolvedValue(null);
});

it("returns the running job at the limit instead of refusing a repeated request", async () => {
  mocks.claim.mockResolvedValue(refused);
  mocks.active.mockResolvedValue({ id: "running" });
  expect(await enqueueMeteredJob({ meter: "question", units: 10 }, job)).toEqual({
    ok: true,
    job: { id: "running" },
    isNew: false,
  });
  mocks.active.mockResolvedValue(null);
  expect(await enqueueMeteredJob({ meter: "question", units: 10 }, job)).toBe(refused);
  expect(mocks.enqueue).not.toHaveBeenCalled();
});

it("ties the claim to the new job and gives it back when joining a running one", async () => {
  mocks.enqueue.mockResolvedValue({ job: { id: "a" }, isNew: true });
  await enqueueMeteredJob({ meter: "summary" }, job);
  expect(mocks.enqueue.mock.calls[0]?.[0].id).toBe(mocks.claim.mock.calls[0]?.[1][0].jobId);
  expect(mocks.release).not.toHaveBeenCalled();
  mocks.enqueue.mockResolvedValue({ job: { id: "b" }, isNew: false });
  await enqueueMeteredJob({ meter: "summary" }, job);
  expect(mocks.release).toHaveBeenCalledOnce();
});
