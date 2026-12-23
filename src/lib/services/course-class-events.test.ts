import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemorySupabase } from "@/test/memory-supabase";

vi.mock("server-only", () => ({}));

let db = createMemorySupabase();
const rpc = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({ from: db.client.from, rpc }),
}));

const { updateCourseWithClasses } = await import("./course-class-events");

const OWNER = "owner";
const now = new Date("2026-10-07T03:00:00Z"); // Wed 12:00 KST

beforeEach(() => {
  rpc.mockReset();
  db = createMemorySupabase({
    courses: [
      {
        id: "course",
        owner_id: OWNER,
        name: "자료구조",
        location: "공학관 301",
        schedule: ["월 09:00-10:15", "수 09:00-10:15"],
        term_start: "2026-09-01",
        term_end: "2026-12-21",
        semester_year: 2026,
        semester_term: "fall",
      },
    ],
    events: [
      // Next Monday's class with its own 10-minute reminder.
      {
        id: "mon",
        owner_id: OWNER,
        course_id: "course",
        source_material_id: "timetable",
        kind: "class",
        starts_at: "2026-10-12T00:00:00.000Z",
        reminder_minutes: 10,
      },
      {
        id: "wed",
        owner_id: OWNER,
        course_id: "course",
        source_material_id: "timetable",
        kind: "class",
        starts_at: "2026-10-14T00:00:00.000Z",
        reminder_minutes: 30,
      },
    ],
  });
});

describe("course edits with class events", () => {
  it("sends the upcoming weekly rows built from the new schedule with the course edit", async () => {
    rpc.mockResolvedValue({ data: "ok", error: null });
    const result = await updateCourseWithClasses({
      ownerId: OWNER,
      courseId: "course",
      patch: { schedule: ["월 09:00-10:15", "수 13:00-14:15 | 본관 102"] },
      now,
    });
    expect(result).toEqual({ ok: true });
    const args = rpc.mock.calls[0][1];
    expect(rpc.mock.calls[0][0]).toBe("update_course_and_classes");
    expect(args.p_from).toBe("2026-10-06T15:00:00.000Z");
    expect(args.p_expected_schedule).toEqual(["월 09:00-10:15", "수 09:00-10:15"]);
    const rows = args.p_rows as Array<Record<string, unknown>>;
    const monday = rows.filter((row) => row.notes === "공학관 301");
    const wednesday = rows.filter((row) => row.notes === "본관 102");
    // Mondays Oct 12 – Dec 21 and Wednesdays Oct 7 – Dec 16 (today's afternoon class counts).
    expect(monday).toHaveLength(11);
    expect(wednesday).toHaveLength(11);
    expect(wednesday[0]).toMatchObject({
      starts_at: "2026-10-07T04:00:00.000Z",
      ends_at: "2026-10-07T05:15:00.000Z",
      source_material_id: "timetable",
      reminder_minutes: 30,
    });
    expect(monday[0].reminder_minutes).toBe(10);
  });

  it("does not touch class times when the edit has no schedule", async () => {
    rpc.mockResolvedValue({ data: "ok", error: null });
    await updateCourseWithClasses({
      ownerId: OWNER,
      courseId: "course",
      patch: { name: "고급 자료구조" },
      now,
    });
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_rows: null, p_expected_schedule: null });
  });

  it("rebuilds from the newer course when another save changed the schedule first", async () => {
    rpc
      .mockResolvedValueOnce({ data: "conflict", error: null })
      .mockResolvedValueOnce({ data: "ok", error: null });
    const result = await updateCourseWithClasses({
      ownerId: OWNER,
      courseId: "course",
      patch: { schedule: [] },
      now,
    });
    expect(result).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls[1][1].p_rows).toEqual([]);
  });

  it("reports a failed save so nothing is half applied", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "57014" } });
    expect(
      await updateCourseWithClasses({
        ownerId: OWNER,
        courseId: "course",
        patch: { schedule: [] },
        now,
      }),
    ).toEqual({ ok: false, reason: "failed" });
  });
  it("keeps single-class changes when the same schedule is saved again", async () => {
    rpc.mockResolvedValue({ data: "ok", error: null });
    await updateCourseWithClasses({
      ownerId: OWNER,
      courseId: "course",
      patch: { name: "고급 자료구조", schedule: ["월 09:00-10:15", "수 09:00-10:15"] },
      now,
    });
    expect(rpc.mock.calls[0][1]).toMatchObject({
      p_rows: null,
      p_expected_schedule: ["월 09:00-10:15", "수 09:00-10:15"],
    });
  });

  it("puts a class on the calendar once when two slots have the same time", async () => {
    rpc.mockResolvedValue({ data: "ok", error: null });
    await updateCourseWithClasses({
      ownerId: OWNER,
      courseId: "course",
      patch: { schedule: ["화 13:00-14:15", "화 13:00-14:15"] },
      now,
    });
    const rows = rpc.mock.calls[0][1].p_rows as Array<{ starts_at: string }>;
    expect(new Set(rows.map((row) => row.starts_at)).size).toBe(rows.length);
    expect(rows).toHaveLength(10);
  });
});
