import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  owner: vi.fn(),
  events: vi.fn(),
  review: vi.fn(),
  quiz: vi.fn(),
  admin: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ tryGetOwnerId: mocks.owner }));
vi.mock("@/lib/data/events", () => ({ listUpcomingEvents: mocks.events }));
vi.mock("@/lib/data/daily-review", () => ({ loadDailyReview: mocks.review }));
vi.mock("@/lib/data/quizzes", () => ({ getQuizForSolving: mocks.quiz }));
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
    mocks.review.mockResolvedValue({
      total: 4,
      blocks: [
        { kind: "retry", quizId: "q-gone", title: "삭제됨", questionIds: [1], inExam: false },
        { kind: "memory", quizId: "q-secret", title: "운영체제", questionIds: [3], inExam: false },
      ],
    });
    mocks.quiz.mockImplementation(async ({ quizId }: { quizId: string }) =>
      quizId === "q-secret"
        ? {
            questions: [
              {
                id: 3,
                topic: "교착 상태",
                stem: "교착 상태가 생기는 네 가지 조건을 모두 고르세요.",
                choices: [{ key: "A", text: "상호 배제 정답-비밀" }],
                answer: "A",
              },
            ],
          }
        : null,
    );
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.version).toBe(1);
    expect(body.reviewDue).toBe(4);
    expect(body.reviewQuestion).toEqual({
      topic: "교착 상태",
      text: "교착 상태가 생기는 네 가지 조건을 모두 고르세요.",
    });
    expect(JSON.stringify(body)).not.toContain("정답-비밀");
    expect(JSON.stringify(body)).not.toContain("q-secret");
    expect(body.classes).toHaveLength(1);
    expect(JSON.stringify(body)).not.toContain("c1");
    expect(chain.eq.mock.calls).toContainEqual(["owner_id", ownerId]);
    expect(mocks.events).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId, excludeClasses: true }),
    );
    expect(mocks.review).toHaveBeenCalledWith(ownerId, expect.objectContaining({ strict: true }));
    expect(mocks.quiz).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId, quizId: "q-secret", onlyQuestionIds: [3] }),
    );
  });

  it("keeps the snapshot when the question lookup fails", async () => {
    mocks.owner.mockResolvedValue(ownerId);
    coursesResult({ data: [], error: null });
    mocks.events.mockResolvedValue([]);
    mocks.review.mockResolvedValue({
      total: 2,
      blocks: [{ kind: "memory", quizId: "q1", title: "t", questionIds: [1], inExam: false }],
    });
    mocks.quiz.mockRejectedValue(new Error("boom"));
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.reviewDue).toBe(2);
    expect(body.reviewQuestion).toBeNull();
  });

  it("returns 503, not an empty snapshot, when a read fails", async () => {
    mocks.owner.mockResolvedValue(ownerId);
    coursesResult({ data: null, error: { message: "boom" } });
    mocks.events.mockResolvedValue([]);
    mocks.review.mockResolvedValue({ total: 0, blocks: [] });
    const res = await GET();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect((await res.json()).classes).toBeUndefined();
  });

  it("returns 503 when the review queue is unavailable", async () => {
    mocks.owner.mockResolvedValue(ownerId);
    coursesResult({ data: [], error: null });
    mocks.events.mockResolvedValue([]);
    mocks.review.mockRejectedValue(new Error("review data unavailable"));
    expect((await GET()).status).toBe(503);
  });
});
