import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  deleted: [] as string[],
  scheduleCleared: false,
  lookupFails: false,
  added: 0,
  changed: 0,
}));

vi.mock("@/lib/supabase/admin", () => {
  const courses = [
    { id: "math", name: "수학" },
    { id: "eng", name: "영어" },
  ];
  const events = [
    { id: "math-old", course_id: "math" },
    { id: "eng-old", course_id: "eng" },
  ];
  function from(table: string) {
    let op = "select";
    let ids: string[] = [];
    const chain = {
      select: () => chain,
      insert: () => {
        op = "insert";
        if (table === "courses") h.added++;
        return chain;
      },
      update: () => {
        if (table === "courses") {
          op = "update";
          h.changed++;
        }
        return chain;
      },
      delete: () => {
        op = "delete";
        return chain;
      },
      eq: () => chain,
      in: (column: string, values: string[]) => {
        ids = values;
        if (column === "id" && op === "delete") h.deleted.push(...values);
        return chain;
      },
      order: () => chain,
      limit: async () =>
        h.lookupFails
          ? { data: null, error: { message: "lost" } }
          : { data: [{ id: "math" }], error: null },
      single: async () => ({ data: { id: "math" }, error: null }),
      // biome-ignore lint/suspicious/noThenProperty: stands in for the thenable query builder
      then: (resolve: (value: unknown) => void) => {
        if (op === "update" && ids.length > 0) h.scheduleCleared = true;
        const data =
          op === "insert"
            ? [{ id: "new" }]
            : table === "courses"
              ? courses
              : events.filter((event) => ids.includes(event.course_id));
        resolve({ data, error: null });
      },
    };
    return chain;
  }
  return { getAdminSupabase: () => ({ from }) };
});

import { confirmTimetable } from "./timetable";

describe("confirmTimetable add mode", () => {
  it("replaces class times only for courses in the upload", async () => {
    const result = await confirmTimetable({
      ownerId: "o",
      mode: "add",
      sourceMaterialId: null,
      termYear: 2026,
      termLabel: "2학기",
      courses: [
        {
          name: "수학",
          professor: null,
          location: null,
          credits: null,
          slots: [{ weekday: "MON", startTime: "09:00", endTime: "10:00", location: null }],
        },
      ],
    });
    expect(result.ok).toBe(true);
    expect(h.deleted).toEqual(["math-old"]);
    expect(h.scheduleCleared).toBe(false);
  });

  it("saves nothing when looking a course up fails", async () => {
    h.lookupFails = true;
    h.added = 0;
    h.changed = 0;
    h.deleted = [];
    const result = await confirmTimetable({
      ownerId: "o",
      mode: "add",
      sourceMaterialId: null,
      termYear: 2026,
      termLabel: "2학기",
      courses: [
        {
          name: "수학",
          professor: null,
          location: null,
          credits: null,
          slots: [{ weekday: "MON", startTime: "09:00", endTime: "10:00", location: null }],
        },
      ],
    });
    h.lookupFails = false;
    expect(result.ok).toBe(false);
    expect([h.added, h.changed, h.deleted]).toEqual([0, 0, []]);
  });
});
