import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  rows: [] as unknown[],
  tools: [] as string[],
  orExpr: "",
  error: null as unknown,
}));

vi.mock("@/lib/data/attempts", () => ({ listRecentAttempts: async () => [] }));
vi.mock("@/lib/supabase/admin", () => {
  const chain = {
    select: () => chain,
    eq: () => chain,
    is: () => chain,
    order: () => chain,
    in: (_column: string, values: string[]) => {
      h.tools = values;
      return chain;
    },
    or: (expr: string) => {
      h.orExpr = expr;
      return chain;
    },
    // Mirrors PostgREST: filters first, then the row limit.
    limit: async (n: number) => {
      if (h.error) return { data: null, error: h.error };
      const materialTools = /tool\.not\.in\.\(([^)]*)\)/.exec(h.orExpr)?.[1].split(",") ?? [];
      return {
        data: (h.rows as { tool: string; materials: unknown }[])
          .filter((row) => h.tools.includes(row.tool))
          .filter((row) => row.materials !== null || !materialTools.includes(row.tool))
          .slice(0, n),
      };
    },
  };
  return { getAdminSupabase: () => ({ from: () => chain }) };
});

import { getRecentActivities } from "./activity";

function row(id: string, tool: string, payload: Record<string, unknown> = {}, material = false) {
  return {
    id,
    tool,
    payload,
    created_at: "2026-12-01T00:00:00Z",
    materials: material ? { id: "m1", title: "강의노트", course_id: "c1" } : null,
  };
}

describe("getRecentActivities", () => {
  it("does not show an unreadable history as an empty one", async () => {
    h.error = { message: "connection lost" };
    await expect(getRecentActivities({ ownerId: "o" })).rejects.toThrow("활동 기록을");
    h.error = null;
  });

  it("leaves out internal AI steps and material work with nothing to open", async () => {
    h.rows = [
      row("1", "summary-verify", {}, true),
      row("2", "lecture-notes"),
      row("3", "event-parse"),
      row("4", "summarize"),
      row("5", "summarize", {}, true),
    ];
    const list = await getRecentActivities({ ownerId: "o" });
    expect(list.map((item) => item.id)).toEqual(["gen-5"]);
  });

  it("reopens a requirement check logged as wizard-assignment", async () => {
    h.rows = [row("6", "wizard-assignment", { assignmentTitle: "중간 리포트" })];
    const [item] = await getRecentActivities({ ownerId: "o" });
    expect(item).toMatchObject({
      kindLabel: "교수 요구사항",
      title: "중간 리포트",
      href: "/dashboard/history/6",
    });
  });

  it("does not let deleted-material rows crowd out older results", async () => {
    h.rows = [
      ...Array.from({ length: 5 }, (_, i) => row(`s${i}`, "summarize")),
      row("p", "presentation", { topic: "발표" }),
      row("t", "timetable"),
    ];
    const list = await getRecentActivities({ ownerId: "o", limit: 5 });
    expect(list.map((item) => item.id)).toEqual(["gen-p", "gen-t"]);
  });
});
