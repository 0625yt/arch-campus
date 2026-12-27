import { afterEach, describe, expect, it, vi } from "vitest";
import { buildDeadlines } from "@/app/dashboard/home-model";

const h = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));

// Minimal query builder: honours the kind filter and the row limit of the events query.
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: (table: string) => {
      let rows = table === "events" ? h.rows : [];
      const query = {
        select: () => query,
        eq: () => query,
        or: () => query,
        order: () => query,
        not: () => query,
        is: () => query,
        in: () => query,
        neq: (column: string, value: unknown) => {
          rows = rows.filter((row) => row[column] !== value);
          return query;
        },
        limit: (count: number) => {
          rows = rows.slice(0, count);
          return query;
        },
        maybeSingle: async () => ({ data: null, error: null }),
        // biome-ignore lint/suspicious/noThenProperty: mimics the awaitable Supabase builder.
        then: (resolve: (value: unknown) => void) => resolve({ data: rows, error: null }),
      };
      return query;
    },
  }),
}));
vi.mock("./attempts", () => ({ listWrongItems: async () => [] }));
vi.mock("./reviews", () => ({ listReviewQueue: async () => [] }));
vi.mock("./wrong-loop", () => ({ listLoopItems: async () => [] }));

import { getCourseSafetyDetail, getTodayOverview } from "./semester-safety";

const HOUR = 60 * 60 * 1000;

function row(id: string, kind: string, hoursFromNow: number) {
  return {
    id,
    kind,
    title: id,
    course_id: "c1",
    starts_at: new Date(Date.now() + hoursFromNow * HOUR).toISOString(),
    ends_at: null,
    all_day: false,
    confirmed: true,
    source_material_id: null,
    courses: null,
  };
}

afterEach(() => {
  h.rows = [];
});

describe("deadlines behind many class sessions", () => {
  it("still finds later deadlines when today alone fills the list", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-09T00:00:00Z"), toFake: ["Date"] });
    h.rows = [
      ...Array.from({ length: 7 }, (_, i) => row(`today-${i}`, "assignment", i + 1)),
      row("later", "exam", 48),
    ];
    const today = await getTodayOverview("owner");
    vi.useRealTimers();
    const later = buildDeadlines(today.homeEvents, new Date("2026-12-09T00:00:00Z"), 3, {
      afterToday: true,
    });
    expect(later.map((d) => d.id)).toEqual(["later"]);
  });

  it("keeps an exam after six classes on the home deadline card", async () => {
    h.rows = [
      ...Array.from({ length: 6 }, (_, i) => row(`class-${i}`, "class", i + 1)),
      row("midterm", "exam", 48),
    ];
    const today = await getTodayOverview("owner");
    expect(buildDeadlines(today.homeEvents, today.now).map((d) => d.id)).toEqual(["midterm"]);
    expect(today.events).toHaveLength(6);
  });

  it("finds a course exam that sits beyond the first 100 events", async () => {
    h.rows = [
      ...Array.from({ length: 120 }, (_, i) => row(`class-${i}`, "class", i + 1)),
      row("final", "exam", 24 * 60),
    ];
    const detail = await getCourseSafetyDetail("owner", "c1", []);
    expect(detail.nextCritical?.id).toBe("final");
  });
});
