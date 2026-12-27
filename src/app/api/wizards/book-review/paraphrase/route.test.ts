import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getJob: vi.fn(),
  enqueue: vi.fn(),
  run: vi.fn(),
  callbacks: [] as Array<() => Promise<void>>,
}));
vi.mock("@/lib/auth", () => ({
  getOwnerId: async () => "owner",
  UnauthorizedError: class extends Error {},
}));
vi.mock("@/lib/ratelimit", () => ({ guardRateLimit: async () => null }));
vi.mock("@/lib/data/jobs", () => ({
  getJob: mocks.getJob,
  enqueueJob: mocks.enqueue,
  markJobRunning: async () => true,
  markJobDone: vi.fn(),
  markJobError: vi.fn(),
}));
vi.mock("@/lib/services/book-review", () => ({ runBookReview: mocks.run }));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (callback: () => Promise<void>) => mocks.callbacks.push(callback),
}));

import { POST } from "./route";

const sourceJobId = "00000000-0000-4000-8000-000000000001";
const request = (body: unknown) =>
  new Request("http://localhost/api/wizards/book-review/paraphrase", {
    method: "POST",
    body: JSON.stringify(body),
  });
const draft = { paraphrasePromptSeed: "담담하고 솔직한 말투로 다시 써 주세요." };
const source = {
  tool: "book-review",
  status: "done",
  inputParams: { bookTitle: "멋진 신세계", bookAuthor: "", notes: ["내 메모예요"] },
  result: { output: draft },
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.callbacks.length = 0;
  mocks.getJob.mockResolvedValue(null);
  mocks.enqueue.mockResolvedValue({ job: { id: "job" } });
  mocks.run.mockResolvedValue({ ok: true, output: draft });
});

it("refuses a draft the client made up", async () => {
  expect((await POST(request({ previous: draft, bookTitle: "다른 책" }))).status).toBe(400);
  expect((await POST(request({ sourceJobId }))).status).toBe(404);
  mocks.getJob.mockResolvedValue({ ...source, tool: "summarize" });
  expect((await POST(request({ sourceJobId }))).status).toBe(404);
  mocks.getJob.mockResolvedValue({ ...source, status: "running" });
  expect((await POST(request({ sourceJobId }))).status).toBe(404);
  expect(mocks.enqueue).not.toHaveBeenCalled();
});

it("rewrites the stored draft with the stored book and notes", async () => {
  const output = {
    ...draft,
    watermark: "AI 초안입니다. 본인 표현으로 다시 써 주세요.",
    bookTitle: "멋진 신세계",
    bookAuthor: "",
    title: "행복이라는 이름의 통제",
    paragraphs: (["intro", "body", "body", "outro"] as const).map((role) => ({
      role,
      text: "행복한 사회는 슬픔을 모른다는 문장이 오래 남았다. ".repeat(4),
      citations: [],
    })),
    disclaimer: "제출 책임은 본인에게 있어요.",
  };
  mocks.getJob.mockResolvedValue({ ...source, result: { output } });
  const response = await POST(request({ sourceJobId, bookTitle: "다른 책" }));
  expect(response.status).toBe(200);
  expect(mocks.getJob).toHaveBeenCalledWith({ ownerId: "owner", jobId: sourceJobId });
  await mocks.callbacks[0]!();
  expect(mocks.run).toHaveBeenCalledWith(
    expect.objectContaining({
      bookTitle: "멋진 신세계",
      notes: ["내 메모예요"],
      paraphraseFrom: expect.objectContaining({ seed: draft.paraphrasePromptSeed }),
    }),
  );
});
