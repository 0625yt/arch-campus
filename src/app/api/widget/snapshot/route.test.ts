import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  owner: vi.fn(),
  events: vi.fn(),
  queue: vi.fn(),
  admin: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ tryGetOwnerId: mocks.owner }));
vi.mock("@/lib/data/events", () => ({ listUpcomingEvents: mocks.events }));
vi.mock("@/lib/data/reviews", () => ({ listReviewQueue: mocks.queue }));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: mocks.admin }));

import { GET } from "./route";

const ownerId = "10000000-0000-4000-8000-000000000001";

function coursesResult(result: { data: unknown; error: unknown }) {
  // A real promise that also exposes the builder methods, like a supabase-js query.
  const chain = Object.assign(Promise.resolve(result), {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
  });
  mocks.admin.mockReturnValue({ from: vi.fn().mockReturnValue(chain) });
  return chain;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
});

describe("GET /api/widget/snapshot", () => {
  it("returns 401 without reading data when logged out", async () => {
    mocks.owner.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.events).not.toHaveBeenCalled();
  });

  it("returns a no-store snapshot scoped to the session owner", async () => {
    mocks.owner.mockResolvedValue(ownerId);
    const chain = coursesResult({
      data: [
        {
          id: "c1",
          name: "운영체제",
          professor: "교수",
          color: "#4F7CFF",
          schedule: ["월 09:00-10:15"],
          location: "공학관 301",
          category: "semester",
        },
      ],
      error: null,
    });
    mocks.events.mockResolvedValue([]);
    mocks.queue.mockResolvedValue([
      { dueAt: "2000-01-01T00:00:00.000Z" },
      { dueAt: "2999-01-01T00:00:00.000Z" },
    ]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.version).toBe(1);
    expect(body.reviewDue).toBe(1);
    expect(body.classes).toHaveLength(1);
    expect(JSON.stringify(body)).not.toContain("c1");
    expect(chain.eq.mock.calls).toContainEqual(["owner_id", ownerId]);
    expect(mocks.events).toHaveBeenCalledWith(expect.objectContaining({ ownerId, strict: true }));
    expect(mocks.queue).toHaveBeenCalledWith(ownerId, { strict: true });
  });

  it("returns 503, not an empty snapshot, when a read fails", async () => {
    mocks.owner.mockResolvedValue(ownerId);
    coursesResult({ data: null, error: { message: "boom" } });
    mocks.events.mockResolvedValue([]);
    mocks.queue.mockResolvedValue([]);
    const res = await GET();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect((await res.json()).classes).toBeUndefined();
  });

  it("returns 503 when the review queue is unavailable", async () => {
    mocks.owner.mockResolvedValue(ownerId);
    coursesResult({ data: [], error: null });
    mocks.events.mockResolvedValue([]);
    mocks.queue.mockRejectedValue(new Error("review data unavailable"));
    expect((await GET()).status).toBe(503);
  });
});
