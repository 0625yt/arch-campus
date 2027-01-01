import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemorySupabase } from "@/test/memory-supabase";

/**
 * Breaks one database read at a time and checks that the routes stop instead of treating the
 * failure as "nothing there", which would save things twice or drop what was linked.
 */
const OWNER = "00000000-0000-4000-8000-000000000001";
const COURSE = "00000000-0000-4000-8000-000000000002";
const LECTURE = "00000000-0000-4000-8000-000000000003";
const MATERIAL = "00000000-0000-4000-8000-000000000004";

const state = vi.hoisted(() => ({
  client: null as unknown as { from: (table: string) => unknown },
  fail: null as null | { table: string; read: number },
  reads: {} as Record<string, number>,
}));

function brokenQuery() {
  const failed = { data: null, error: { message: "connection lost" } };
  const query: Record<string | symbol, unknown> = new Proxy(
    {},
    {
      get: (_target, name) =>
        name === "then"
          ? (done: (value: unknown) => unknown) => Promise.resolve(failed).then(done)
          : () => query,
    },
  );
  return query;
}

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/server-log", () => ({ logServerError: () => {} }));
vi.mock("@/lib/auth", () => ({
  getOwnerId: async () => OWNER,
  tryGetOwnerId: async () => OWNER,
  UnauthorizedError: class extends Error {},
}));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: (table: string) => {
      state.reads[table] = (state.reads[table] ?? 0) + 1;
      return state.fail?.table === table && state.fail.read === state.reads[table]
        ? brokenQuery()
        : state.client.from(table);
    },
  }),
}));

import { POST as createCourse } from "./courses/route";
import { PATCH as editLecture } from "./lectures/[id]/route";
import { POST as confirmSyllabus } from "./syllabus/confirm/route";

let db: ReturnType<typeof createMemorySupabase>;

beforeEach(() => {
  db = createMemorySupabase({
    courses: [
      {
        id: COURSE,
        owner_id: OWNER,
        name: "운영체제",
        archived: false,
        category: "semester",
        semester_year: 2027,
        semester_term: "spring",
      },
    ],
    events: [
      {
        id: "exam",
        owner_id: OWNER,
        course_id: COURSE,
        kind: "exam",
        title: "중간고사",
        starts_at: "2027-04-20T00:00:00+09:00",
      },
    ],
    materials: [{ id: MATERIAL, owner_id: OWNER, course_id: COURSE }],
    lecture_recordings: [
      { id: LECTURE, owner_id: OWNER, course_id: COURSE, linked_material_ids: [MATERIAL] },
    ],
  });
  state.client = db.client as typeof state.client;
  state.fail = null;
  state.reads = {};
});

const post = (body: unknown) =>
  new Request("http://test.local", { method: "POST", body: JSON.stringify(body) });

const syllabus = () =>
  confirmSyllabus(
    post({
      courseId: COURSE,
      events: [{ kind: "exam", title: "중간고사", startsAt: "2027-04-20T00:00:00+09:00" }],
    }),
  );

describe("a read that fails midway", () => {
  it("skips an exam that is already in the calendar", async () => {
    expect((await syllabus()).status).toBe(200);
    expect(db.rows("events")).toHaveLength(1);
  });

  it.each([1, 2])("does not add the exam again when event read %i fails", async (read) => {
    state.fail = { table: "events", read };
    expect((await syllabus()).status).toBe(503);
    expect(db.rows("events")).toHaveLength(1);
  });

  it("does not create the same course twice", async () => {
    state.fail = { table: "courses", read: 1 };
    const response = await createCourse(
      post({ name: "운영체제", category: "semester", semesterYear: 2027, semesterTerm: "spring" }),
    );
    expect(response.status).toBe(503);
    expect(db.rows("courses")).toHaveLength(1);
  });

  it("keeps the materials linked to a recording", async () => {
    state.fail = { table: "materials", read: 1 };
    const response = await editLecture(post({ linkedMaterialIds: [MATERIAL] }), {
      params: Promise.resolve({ id: LECTURE }),
    });
    expect(response.status).toBe(503);
    expect(db.rows("lecture_recordings")[0]?.linked_material_ids).toEqual([MATERIAL]);
  });
});
