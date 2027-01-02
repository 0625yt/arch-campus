import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  send: vi.fn(),
  rpc: vi.fn(),
  results: {} as Record<string, { data?: unknown; error: unknown; count?: number }>,
  removed: [] as string[],
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/push", () => ({ sendDigestPush: mocks.send }));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: mocks.admin }));

import { dispatchDailyDigests, isMissingDigestSchema, loadDigestInput } from "./daily-digest";

const delivery = {
  id: "delivery",
  owner_id: "owner-a",
  subscription_id: "subscription",
  digest_date: "2026-12-07",
  lease_token: "lease",
};
// 2026-12-07 08:00 KST, a Monday.
const NOW = new Date("2026-12-06T23:00:00Z");

function table(name: string) {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "lt", "in", "or", "order", "limit"])
    query[method] = () => query;
  query.delete = () => {
    mocks.removed.push(name);
    return query;
  };
  query.maybeSingle = async () => mocks.results[name];
  // biome-ignore lint/suspicious/noThenProperty: mimics the awaitable query builder
  query.then = (resolve: (value: unknown) => unknown) => resolve(mocks.results[name]);
  return query;
}

describe("daily digest", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.removed = [];
    mocks.results = {
      push_subscriptions: { data: { endpoint: "e", p256dh: "k", auth: "a" }, error: null },
      review_cards: { count: 12, error: null },
      events: {
        data: [
          {
            kind: "assignment",
            starts_at: "2026-12-01T00:00:00Z",
            ends_at: "2026-12-08T14:59:00Z",
          },
          { kind: "exam", starts_at: "2026-12-20T01:00:00Z", ends_at: null },
        ],
        error: null,
      },
      courses: {
        data: [
          {
            id: "c1",
            name: "운영체제",
            professor: null,
            color: null,
            location: null,
            schedule: ["월 10:30-12:00"],
            category: "semester",
          },
        ],
        error: null,
      },
    };
    mocks.rpc.mockImplementation(async (name: string) =>
      name === "claim_daily_digests"
        ? { data: [delivery], error: null }
        : { data: true, error: null },
    );
    mocks.admin.mockReturnValue({ rpc: mocks.rpc, from: table });
  });

  it("counts due reviews, deadlines within two days and the first class", async () => {
    const input = await loadDigestInput("owner-a", NOW);
    expect(input.dueReviews).toBe(12);
    expect(input.deadlineDays).toEqual([1]);
    expect(input.firstClassMinute).toBe(630);
  });

  it("sends a count-only line and settles it as sent", async () => {
    expect(await dispatchDailyDigests()).toEqual({ sent: 1, skipped: 0, retried: 0, closed: 0 });
    const body = mocks.send.mock.calls[0][2] as string;
    expect(body).toContain("복습 12문제");
    expect(body).not.toContain("운영체제");
    expect(mocks.rpc).toHaveBeenCalledWith(
      "finish_daily_digest",
      expect.objectContaining({ p_outcome: "sent" }),
    );
  });

  it("skips the push when there is nothing to review or hand in", async () => {
    mocks.results.review_cards = { count: 0, error: null };
    mocks.results.events = { data: [], error: null };
    expect(await dispatchDailyDigests()).toMatchObject({ sent: 0, skipped: 1 });
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledWith(
      "finish_daily_digest",
      expect.objectContaining({ p_outcome: "skipped" }),
    );
  });

  it("retries instead of sending a wrong line when a read fails", async () => {
    mocks.results.review_cards = { count: undefined, error: { message: "down" } };
    expect(await dispatchDailyDigests()).toMatchObject({ sent: 0, retried: 1 });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("removes expired subscriptions", async () => {
    mocks.send.mockRejectedValue({ statusCode: 410 });
    expect(await dispatchDailyDigests()).toMatchObject({ closed: 1 });
    expect(mocks.removed).toEqual(["push_subscriptions"]);
  });

  it("sends the evening nudge to the review page only while review is left", async () => {
    mocks.rpc.mockImplementation(async (name: string) =>
      name === "claim_daily_digests"
        ? { data: [{ ...delivery, kind: "review" }], error: null }
        : { data: true, error: null },
    );
    expect(await dispatchDailyDigests()).toMatchObject({ sent: 1 });
    expect(mocks.send.mock.calls[0][2]).toBe("오늘 복습 12문제가 남았어요. 약 18분이면 끝나요");
    expect(mocks.send.mock.calls[0][3]).toBe("review");

    mocks.send.mockClear();
    mocks.results.review_cards = { count: 0, error: null };
    expect(await dispatchDailyDigests()).toMatchObject({ sent: 0, skipped: 1 });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("does nothing before migration 0059 is applied", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "x" } });
    expect(await dispatchDailyDigests()).toEqual({ sent: 0, skipped: 0, retried: 0, closed: 0 });
    expect(isMissingDigestSchema({ code: "42P01" })).toBe(true);
    expect(isMissingDigestSchema({ code: "23505" })).toBe(false);
    expect(
      isMissingDigestSchema({
        code: "42501",
        message: "permission denied for table daily_digest_settings",
      }),
    ).toBe(false);
  });
});
