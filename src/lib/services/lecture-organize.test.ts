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
