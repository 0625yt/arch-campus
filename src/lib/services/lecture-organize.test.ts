import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: () => ({}) }));
vi.mock("@/lib/data/generation-log", () => ({ logGenerationUsage: vi.fn() }));
vi.mock("@/lib/server-log", () => ({ logServerError: vi.fn() }));
vi.mock("@/lib/claude", async (original) => ({
  ...(await original<typeof import("@/lib/claude")>()),
  generate: mocks.generate,
}));

import { organizeLectureNotes } from "./lecture-recording";

const segments = Array.from({ length: 200 }, (_, i) => ({
  start: i * 60,
  text: `${i}번째 말 ${"가".repeat(900)}`,
}));
const organize = () =>
  organizeLectureNotes({
    ownerId: "owner",
    recordingId: "recording",
    courseId: null,
    title: "긴 강의",
    durationSeconds: 200 * 60,
    recordedAt: "2026-12-21T00:00:00Z",
    segments,
    bookmarks: [{ at: 199 * 60, kind: "memo", note: "끝부분 표시" }],
    linkedMaterialIds: [],
    signal: new AbortController().signal,
  });
const answer = (summary: string) => ({
  modelId: "claude-haiku-5-5",
  usage: { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheCreationTokens: 0 },
  text: JSON.stringify({
    summary: [summary],
    keyConcepts: [],
    sections: [],
    emphasis: [],
    beyondMaterial: [],
    reviewQuestions: [],
  }),
});

beforeEach(() => vi.clearAllMocks());

it("organizes the end of a long transcript too, and gives each mark to its own part", async () => {
  mocks.generate.mockResolvedValueOnce(answer("앞")).mockResolvedValueOnce(answer("뒤"));
  const result = await organize();
  expect(result).toMatchObject({ failed: false, partial: false, notes: { summary: ["앞", "뒤"] } });
  const inputs = mocks.generate.mock.calls.map(([call]) => call.userInput as string);
  expect(inputs[1]).toContain("199번째 말");
  expect(inputs.map((input) => input.includes("끝부분 표시"))).toEqual([false, true]);
});

it("keeps what worked when one part fails, and says it is partial", async () => {
  mocks.generate.mockResolvedValueOnce(answer("앞")).mockRejectedValueOnce(new Error("timeout"));
  expect(await organize()).toMatchObject({
    failed: false,
    partial: true,
    notes: { summary: ["앞"] },
  });
});

it("asks for the two halves when the answer runs out of room", async () => {
  const cut = { ...answer("잘림"), text: '{"summary": ["잘', finishReason: "length" };
  mocks.generate
    .mockResolvedValueOnce(cut)
    .mockResolvedValueOnce(answer("나머지"))
    .mockResolvedValueOnce(answer("첫 절반"))
    .mockResolvedValueOnce(answer("둘째 절반"));
  const result = await organize();
  expect(mocks.generate).toHaveBeenCalledTimes(4);
  expect(mocks.generate.mock.calls.every(([call]) => call.effort === "low")).toBe(true);
  expect(result).toMatchObject({ failed: false, partial: false });
  expect(result.notes.summary).toEqual(expect.arrayContaining(["첫 절반", "둘째 절반", "나머지"]));
});

it("does not split again when a half is cut off too", async () => {
  mocks.generate.mockResolvedValue({ ...answer("잘림"), text: "{", finishReason: "length" });
  const result = await organize();
  // Two parts, each asked once and then in two halves.
  expect(mocks.generate).toHaveBeenCalledTimes(6);
  expect(result.failed).toBe(true);
});

it("keeps both halves when every part comes back with a full list of topics", async () => {
  const full = (from: number, name: string) => {
    const base = answer(name);
    const sections = Array.from({ length: 20 }, (_, i) => ({
      title: `${name} ${i}`,
      start: (from + i) * 60,
      summary: "설명",
      materialRefs: [],
      coverage: "not-in-material",
    }));
    return { ...base, text: JSON.stringify({ ...JSON.parse(base.text), sections }) };
  };
  mocks.generate
    .mockResolvedValueOnce({ ...answer("잘림"), text: "{", finishReason: "length" })
    .mockResolvedValueOnce(full(160, "뒤"))
    .mockResolvedValueOnce(full(0, "첫 절반"))
    .mockResolvedValueOnce(full(70, "둘째 절반"));
  const titles = (await organize()).notes.sections.map((section) => section.title);
  for (const name of ["첫 절반", "둘째 절반", "뒤"])
    expect(titles.some((title) => title.startsWith(name))).toBe(true);
});

it("keeps the notes when the model returns one list too long or one broken item", async () => {
  const base = answer("요약");
  const concepts = Array.from({ length: 45 }, (_, i) => ({
    term: `개념 ${i}`,
    explanation: i === 0 ? "가".repeat(900) : "설명",
    at: i * 60 + 0.5,
  }));
  const text = JSON.stringify({
    ...JSON.parse(base.text),
    keyConcepts: [...concepts, { term: "시각이 없는 개념" }],
    reviewQuestions: null,
  });
  mocks.generate.mockResolvedValue({ ...base, text });
  const { notes, failed } = await organizeLectureNotes({
    ownerId: "owner",
    recordingId: "recording",
    courseId: null,
    title: "강의",
    durationSeconds: 3600,
    recordedAt: "2026-12-21T00:00:00Z",
    segments: segments.slice(0, 60),
    bookmarks: [],
    linkedMaterialIds: [],
    signal: new AbortController().signal,
  });
  expect(failed).toBe(false);
  expect(notes.keyConcepts).toHaveLength(30);
  expect(notes.keyConcepts[0].explanation).toHaveLength(400);
  // The end of the class is still there, not only its first thirty concepts.
  expect(notes.keyConcepts.at(-1)?.at).toBeGreaterThan(40 * 60);
});
