import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  result: {} as { data: unknown; error: unknown },
  calls: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => {
    const query: Record<string, unknown> = {
      // biome-ignore lint/suspicious/noThenProperty: the Supabase query builder is awaitable
      then: (done: (value: unknown) => unknown) => Promise.resolve(state.result).then(done),
    };
    for (const name of ["from", "select", "eq", "not", "order", "limit"])
      query[name] = (...args: unknown[]) => {
        state.calls.push([name, ...args]);
        return query;
      };
    return query;
  },
}));

import { listToolCourses, listToolMaterials } from "./tool-inputs";

beforeEach(() => {
  state.calls = [];
});

it("does not pass a failed read off as having no courses or materials", async () => {
  state.result = { data: null, error: { message: "connection lost" } };
  await expect(listToolCourses("owner")).rejects.toThrow("과목을 불러오지 못했어요.");
  await expect(listToolMaterials("owner")).rejects.toThrow("자료를 불러오지 못했어요.");
});

it("keeps a student with nothing yet on the empty state", async () => {
  state.result = { data: [], error: null };
  await expect(listToolCourses("owner")).resolves.toEqual([]);
  await expect(listToolMaterials("owner")).resolves.toEqual([]);
});

it("reads only the owner's materials and skips unreadable ones unless asked", async () => {
  state.result = {
    data: [{ id: "m", title: "3주차", type: "lecture", course_id: "c", page_count: 4 }],
    error: null,
  };
  await expect(listToolMaterials("owner")).resolves.toEqual([
    { id: "m", title: "3주차", type: "lecture", courseId: "c", pageCount: 4 },
  ]);
  expect(state.calls).toContainEqual(["eq", "owner_id", "owner"]);
  expect(state.calls).toContainEqual(["not", "full_text", "is", null]);
  state.calls = [];
  await listToolMaterials("owner", { withTextOnly: false });
  expect(state.calls.some(([name]) => name === "not")).toBe(false);
});
