import { beforeEach, describe, expect, it, vi } from "vitest";

const lease = vi.hoisted(() => vi.fn());
const release = vi.hoisted(() => vi.fn());
const generate = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({
  getOwnerId: async () => "owner",
  UnauthorizedError: class extends Error {},
}));
vi.mock("@/lib/ratelimit", () => ({ guardRateLimit: async () => null }));
vi.mock("@/lib/services/twin-questions", () => ({ generateTwinQuestions: generate }));
vi.mock("@/lib/data/wrong-loop", () => ({
  getExamFocus: async () => new Map(),
  isLoopDue: () => true,
  leaseTwins: lease,
  releaseTwins: release,
  listLoopItems: async () =>
    ["a", "b"].map((id) => ({
      id,
      quizId: "q",
      questionId: 1,
      topic: "t",
      stage: "twin",
      dueAt: "2026-12-01T00:00:00Z",
      misses: 1,
      twinQuizId: null,
      twinQuestionId: null,
      quizTitle: "퀴즈",
      courseId: null,
      materialId: null,
    })),
}));

import { POST } from "./route";

describe("POST /api/review/twins", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    generate.mockResolvedValue({ ok: true, made: 1, skipped: 0, quizIds: ["new"] });
  });

  it("pays only for the items this request took", async () => {
    lease.mockResolvedValue({ ids: ["b"], at: "t" });
    expect((await POST()).status).toBe(200);
    expect(generate.mock.calls[0][0].items.map((item: { id: string }) => item.id)).toEqual(["b"]);
    expect(release).toHaveBeenCalledWith("owner", { ids: ["b"], at: "t" });
  });

  it("makes nothing while another request is making them", async () => {
    lease.mockResolvedValue({ ids: [], at: "t" });
    expect((await POST()).status).toBe(409);
    expect(generate).not.toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
  });

  it("makes nothing when the lease cannot be taken", async () => {
    lease.mockResolvedValue(null);
    expect((await POST()).status).toBe(503);
    expect(generate).not.toHaveBeenCalled();
  });

  it("gives the items back when making them throws", async () => {
    lease.mockResolvedValue({ ids: ["a", "b"], at: "t" });
    generate.mockRejectedValue(new Error("down"));
    await expect(POST()).rejects.toThrow("down");
    expect(release).toHaveBeenCalledWith("owner", { ids: ["a", "b"], at: "t" });
  });
});
