import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  deleted: [] as string[],
  scheduleCleared: false,
  lookupFails: false,
  writes: 0,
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
    let byName = false;
    const chain = {
      select: () => chain,
      insert: () => {
        op = "insert";
        h.writes++;
        return chain;
      },
      update: () => {
        if (table === "courses") op = "update";
        h.writes++;
        return chain;
      },
      delete: () => {
        op = "delete";
        return chain;
      },
      eq: () => chain,
      in: (column: string, values: string[]) => {
        ids = values;
        byName = column === "name";
        if (column === "id" && op === "delete") h.deleted.push(...values);
        return chain;
      },
      maybeSingle: async () => ({ data: { id: "math" }, error: null }),
      single: async () => ({ data: { id: "math" }, error: null }),
      // biome-ignore lint/suspicious/noThenProperty: stands in for the thenable query builder
      then: (resolve: (value: unknown) => void) => {
        if (byName && h.lookupFails) return resolve({ data: null, error: { message: "lost" } });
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

  it("saves nothing when the courses cannot be looked up", async () => {
    h.lookupFails = true;
    h.writes = 0;
    const slot = { weekday: "MON" as const, startTime: "09:00", endTime: "10:00", location: null };
    const course = { professor: null, location: null, credits: null, slots: [slot] };
    const result = await confirmTimetable({
      ownerId: "o",
      mode: "add",
      sourceMaterialId: null,
      termYear: 2026,
      termLabel: "2학기",
      courses: [
        { ...course, name: "수학" },
        { ...course, name: "영어" },
      ],
    });
    h.lookupFails = false;
    expect(result.ok).toBe(false);
    expect(h.writes).toBe(0);
  });
});
