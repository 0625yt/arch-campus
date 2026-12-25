import { beforeEach, expect, it, vi } from "vitest";
import { materialUploadFingerprint, reuseMaterialRegistration } from "./material-registrations";

const state = vi.hoisted(() => ({
  material: null as null | {
    storage_path: string;
    original_filename: string;
    course_id: string | null;
    page_count: number;
  },
  batches: [] as Array<
    Array<{
      id: string;
      tool: string;
      status: string;
      input_params: { uploadFingerprint?: string; uploadQuiz?: boolean; skipQuiz?: string };
    }>
  >,
  filters: [] as Array<[string, unknown]>,
}));
vi.mock("node:timers/promises", () => ({ setTimeout: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: () => {
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => {
          state.filters.push([key, value]);
          return query;
        },
        in: () => query,
        order: () => query,
        maybeSingle: async () => ({ data: state.material, error: null }),
        limit: async () => ({
          data: state.batches.length > 1 ? state.batches.shift() : (state.batches[0] ?? []),
          error: null,
        }),
      };
      return query;
    },
  }),
}));
const input = { ownerId: "owner", materialId: "material", fingerprint: "digest" };
const jobs = ["summarize", "quiz"].map((tool) => ({
  id: tool,
  tool,
  status: "done",
  input_params: { uploadFingerprint: "digest" },
}));
beforeEach(() => {
  state.material = {
    storage_path: "owner/file.pdf",
    original_filename: "자료.pdf",
    course_id: "course",
    page_count: 2,
  };
  state.batches = [jobs];
  state.filters = [];
});
it("returns existing completed jobs without creating a second paid generation", async () => {
  const r = await reuseMaterialRegistration(input);
  expect(r).toMatchObject({
    kind: "reused",
    jobs: { summarize: { id: "summarize", status: "done" }, quiz: { id: "quiz", status: "done" } },
  });
  expect(state.filters).toContainEqual(["owner_id", "owner"]);
});
it("does not reveal a foreign or deleted registration", async () => {
  state.material = null;
  expect(await reuseMaterialRegistration(input)).toEqual({ kind: "conflict" });
});
it("refuses replay with different source, course or generation parameters", async () => {
  expect(await reuseMaterialRegistration({ ...input, fingerprint: "different" })).toEqual({
    kind: "conflict",
  });
});
it("waits for the winning request to enqueue an explicitly requested quiz", async () => {
  state.batches = [[jobs[0]], jobs];
  const response = await reuseMaterialRegistration({ ...input, expectQuiz: true });
  expect(response).toMatchObject({ kind: "reused", jobs: { quiz: { id: "quiz" } } });
});
it("reuses a summary-only registration without waiting for a quiz", async () => {
  state.batches = [
    [{ ...jobs[0], input_params: { uploadFingerprint: "digest", uploadQuiz: false } }],
  ];
  expect(await reuseMaterialRegistration(input)).toEqual({
    kind: "reused",
    pageCount: 2,
    jobs: { summarize: { id: "summarize", status: "done" } },
  });
  expect(await reuseMaterialRegistration({ ...input, expectQuiz: true })).toEqual({
    kind: "conflict",
  });
});
it("reuses an upload whose quiz was skipped at the monthly limit", async () => {
  state.batches = [
    [
      {
        ...jobs[0],
        input_params: { uploadFingerprint: "digest", uploadQuiz: true, skipQuiz: "quota" },
      },
    ],
  ];
  expect(await reuseMaterialRegistration({ ...input, expectQuiz: true })).toMatchObject({
    kind: "reused",
    jobs: { summarize: { id: "summarize" } },
  });
});
it("keeps an unfinished registration pending instead of fabricating job IDs", async () => {
  state.batches = [[]];
  expect(await reuseMaterialRegistration(input)).toEqual({ kind: "pending" });
});
it("only accepts a legacy single-file replay when its owner-scoped metadata matches", async () => {
  state.batches = [jobs.map((j) => ({ ...j, input_params: {} }))];
  const legacySingle = { storagePath: "owner/file.pdf", filename: "자료.pdf", courseId: "course" };
  expect((await reuseMaterialRegistration({ ...input, legacySingle })).kind).toBe("reused");
  expect(
    (
      await reuseMaterialRegistration({
        ...input,
        legacySingle: { ...legacySingle, storagePath: "owner/other.pdf" },
      })
    ).kind,
  ).toBe("conflict");
});
it("fingerprints source order and settings while treating equivalent Korean normalization equally", () => {
  const p = {
    mode: "merged" as const,
    courseId: "course",
    title: "합본",
    type: "lecture",
    difficulty: "보통",
    count: 2,
    intentNote: "",
    sources: [
      { storagePath: "a", filename: "한글.pdf", mimeType: "application/pdf" },
      { storagePath: "b", filename: "둘째.pdf", mimeType: "application/pdf" },
    ],
  };
  const hash = materialUploadFingerprint(p);
  expect(
    materialUploadFingerprint({
      ...p,
      sources: p.sources.map((s) => ({ ...s, filename: s.filename.normalize("NFD") })),
    }),
  ).toBe(hash);
  expect(materialUploadFingerprint({ ...p, sources: [...p.sources].reverse() })).not.toBe(hash);
  expect(materialUploadFingerprint({ ...p, count: 3 })).not.toBe(hash);
});
