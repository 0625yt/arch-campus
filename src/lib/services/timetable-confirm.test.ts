import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  deleted: [] as string[],
  scheduleCleared: false,
  lookupFails: false,
  added: 0,
  changed: 0,
  deleteFails: false,
  oldLeft: true,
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
        if (op === "delete" && h.deleteFails && ids.includes("math-old")) {
          resolve({ data: null, error: { message: "lost" } });
          return;
        }
        if (op === "select" && table === "events" && ids.includes("math-old")) {
          resolve({ data: h.oldLeft ? [{ id: "math-old" }] : [], error: null });
          return;
        }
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

import { confirmTimetable, ownDoubles } from "./timetable";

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

describe("confirmTimetable when the old times cannot be removed", () => {
  const save = () =>
    confirmTimetable({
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

  it("takes the new times back while the old timetable stands", async () => {
    Object.assign(h, { deleteFails: true, oldLeft: true, deleted: [] });
    expect((await save()).ok).toBe(false);
    expect(h.deleted).toEqual(["math-old", "new"]);
  });

  it("keeps the new times when another save already removed the old ones", async () => {
    Object.assign(h, { deleteFails: true, oldLeft: false, deleted: [] });
    expect((await save()).ok).toBe(true);
    expect(h.deleted).toEqual(["math-old"]);
    h.deleteFails = false;
  });
});

describe("ownDoubles", () => {
  const row = (id: string, second: number, starts = "09:00") => ({
    id,
    course_id: "math",
    starts_at: starts,
    ends_at: "10:00",
    created_at: `2026-09-01T00:00:0${second}Z`,
  });

  it("lets exactly one of two saves keep its class times", () => {
    const rows = [row("b", 1), row("a", 2)];
    expect(ownDoubles(rows, ["a"])).toEqual(["a"]);
    expect(ownDoubles(rows, ["b"])).toEqual([]);
    const tie = [row("b", 1), row("a", 1)];
    expect([...ownDoubles(tie, ["a"]), ...ownDoubles(tie, ["b"])]).toEqual(["b"]);
  });

  it("leaves other times and other saves alone", () => {
    expect(ownDoubles([row("a", 1), row("b", 2, "11:00")], ["a", "b"])).toEqual([]);
    expect(ownDoubles([row("a", 1), row("b", 2), row("c", 3, "11:00")], ["c"])).toEqual([]);
  });
});
