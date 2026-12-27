import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  owner: vi.fn(),
  guard: vi.fn(),
  enqueue: vi.fn(),
  parse: vi.fn(),
  download: vi.fn(),
  expiredPath: "",
  summarize: vi.fn(),
  quiz: vi.fn(),
  markError: vi.fn(),
  update: vi.fn(),
  insert: vi.fn(),
  callbacks: [] as Array<() => Promise<void>>,
  saveError: null as null | { message: string },
  dispatch: vi.fn(),
  reuse: vi.fn(),
  insertError: null as null | { code: string; message: string },
  claim: vi.fn(),
  release: vi.fn(),
  keep: vi.fn(),
  profile: vi.fn(),
  markDone: vi.fn(),
}));
vi.mock("@/lib/plan-quota", () => ({ claimPlanUsage: mocks.claim }));
vi.mock("@/lib/data/course-exams", () => ({ getExamProfile: mocks.profile }));
vi.mock("@/lib/auth", () => ({
  getOwnerId: mocks.owner,
  UnauthorizedError: class extends Error {},
}));
vi.mock("@/lib/ratelimit", () => ({ guardRateLimit: mocks.guard }));
vi.mock("@/lib/audit", () => ({ pickRequestContext: () => ({}), recordAudit: vi.fn() }));
vi.mock("@/lib/data/jobs", () => ({
  enqueueJob: mocks.enqueue,
  markJobError: mocks.markError,
  markJobDone: mocks.markDone,
}));
vi.mock("@/lib/storage", () => {
  class UploadNotRegistrableError extends Error {
    status = 410;
  }
  return {
    downloadMaterialFile: mocks.download,
    UploadNotRegistrableError,
    assertRegistrableUploads: async ({ paths }: { paths: string[] }) => {
      if (paths[0] === mocks.expiredPath)
        throw new UploadNotRegistrableError("올린 지 오래된 파일이에요.");
    },
  };
});
vi.mock("@/lib/services/dispatch-material-job", () => ({ dispatchMaterialJob: mocks.dispatch }));
vi.mock("@/lib/data/material-registrations", async (original) => ({
  ...(await original<typeof import("@/lib/data/material-registrations")>()),
  reuseMaterialRegistration: mocks.reuse,
}));
vi.mock("@/lib/parsers", async (original) => ({
  ...(await original<typeof import("@/lib/parsers")>()),
  parseDocument: mocks.parse,
}));
vi.mock("@/app/api/materials/route", () => ({
  runSummarizeJob: mocks.summarize,
  runQuizJob: mocks.quiz,
  stripExt: (name: string) => name.replace(/\.[^.]+$/, ""),
}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (callback: () => Promise<void>) => mocks.callbacks.push(callback),
}));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: () => {
      const chain = {
        insert: mocks.insert,
        update: mocks.update,
        select: () => chain,
        eq: () => chain,
        single: async () => ({
          data: mocks.insertError ? null : { id: materialId },
          error: mocks.insertError,
        }),
        maybeSingle: async () => ({ data: { id: courseId }, error: null }),
        // biome-ignore lint/suspicious/noThenProperty: Supabase query builders are intentionally awaitable.
        then: (resolve: (result: unknown) => unknown) =>
          Promise.resolve({ error: mocks.saveError }).then(resolve),
      };
      mocks.insert.mockReturnValue(chain);
      mocks.update.mockReturnValue(chain);
      return chain;
    },
  }),
}));

import { UnauthorizedError } from "@/lib/auth";
import { POST } from "./route";

const ownerId = "00000000-0000-4000-8000-000000000001";
const materialId = "00000000-0000-4000-8000-000000000002";
const courseId = "00000000-0000-4000-8000-000000000003";
const body = {
  storagePath: `${ownerId}/${materialId}.pdf`,
  filename: "UX 프로그래밍.pdf",
  materialId,
  courseId,
  mimeType: "application/pdf",
};
const request = (overrides = {}) =>
  new Request("http://localhost/api/materials/finalize", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...body, ...overrides }),
  });
/** Grants what was asked, except for the meters given here. */
const allowance = (left: Record<string, number>) =>
  mocks.claim.mockImplementation(
    async (_owner: string, items: Array<{ meter: string; units?: number }>) => ({
      ok: true,
      claim: {
        granted: (meter: string) =>
          left[meter] ?? items.find((item) => item.meter === meter)?.units ?? 1,
        keep: mocks.keep,
        release: mocks.release,
        settle: vi.fn(),
      },
    }),
  );
beforeEach(() => {
  vi.clearAllMocks();
  mocks.callbacks.length = 0;
  mocks.saveError = null;
  mocks.insertError = null;
  mocks.dispatch.mockResolvedValue(false);
  mocks.owner.mockResolvedValue(ownerId);
  mocks.guard.mockResolvedValue(null);
  allowance({});
  mocks.profile.mockResolvedValue(null);
  mocks.enqueue.mockImplementation(async ({ tool }: { tool: string }) => ({
    job: { id: tool, status: "pending" },
    isNew: true,
  }));
  mocks.download.mockResolvedValue(new Uint8Array([1]));
  mocks.parse.mockResolvedValue({
    text: "CSS는 HTML의 모양을 꾸민다.",
    sanitizedText: "CSS는 HTML의 모양을 꾸민다.",
    source: "pdf",
    pageCount: 1,
    warnings: [],
  });
});

describe("direct upload finalization", () => {
  it("reuses a matching registration after a lost response without re-enqueueing or reparsing", async () => {
    mocks.insertError = { code: "23505", message: "duplicate key" };
    mocks.reuse.mockResolvedValue({
      kind: "reused",
      pageCount: 1,
      jobs: { summarize: { id: "summary", status: "done" }, quiz: { id: "quiz", status: "done" } },
    });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect((await response.json()).jobs.quiz.id).toBe("quiz");
    expect(mocks.enqueue).not.toHaveBeenCalled();
    expect(mocks.callbacks).toHaveLength(0);
  });
  it("returns a readable conflict for the same ID with different upload conditions", async () => {
    mocks.insertError = { code: "23505", message: "duplicate key materials_pkey" };
    mocks.reuse.mockResolvedValue({ kind: "conflict" });
    const response = await POST(request());
    expect(response.status).toBe(409);
    expect(JSON.stringify(await response.json())).not.toContain("materials_pkey");
  });
  it("requires login and rejects a foreign storage prefix before insertion", async () => {
    mocks.owner.mockRejectedValueOnce(new UnauthorizedError("로그인 필요"));
    expect((await POST(request())).status).toBe(401);
    expect((await POST(request({ storagePath: "someone-else/private.pdf" }))).status).toBe(403);
    expect(mocks.insert).not.toHaveBeenCalled();
  });
  it("stores the text but leaves the summary to the student's own AI when asked", async () => {
    mocks.markDone.mockResolvedValue(undefined);
    expect((await POST(request({ ownAiSummary: true }))).status).toBe(200);
    expect(mocks.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        tool: "summarize",
        inputParams: expect.objectContaining({ skipSummary: "own-ai" }),
      }),
    );
    // The upload counts as a material, but no summary is taken from the plan.
    expect(mocks.claim.mock.calls[0][1]).toEqual([{ meter: "material" }]);
    await mocks.callbacks[0]();
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ full_text: "CSS는 HTML의 모양을 꾸민다." }),
    );
    expect(mocks.markDone).toHaveBeenCalledWith(
      expect.objectContaining({ result: { skippedSummary: "own-ai" }, costUsd: 0 }),
    );
    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(mocks.summarize).not.toHaveBeenCalled();
  });
  it("spends no AI budget on a text file summarised by the student's own AI", async () => {
    const budgetUsed = async (kind: string) =>
      kind === "ai" ? new Response(null, { status: 429 }) : null;
    mocks.guard.mockImplementation(budgetUsed);
    const text = { filename: "notes.txt", mimeType: "text/plain", ownAiSummary: true };
    expect((await POST(request(text))).status).toBe(200);
    const picture = { filename: "scan.png", mimeType: "image/png" };
    expect((await POST(request({ ...text, ...picture }))).status).toBe(429);
    expect((await POST(request({ ...text, ownAiSummary: false }))).status).toBe(429);
    expect((await POST(request({ ...text, count: 10 }))).status).toBe(429);
  });
  it("asks for a new upload when the file waited too long to be registered", async () => {
    mocks.expiredPath = `${ownerId}/${materialId}.pdf`;
    try {
      const response = await POST(request());
      expect(response.status).toBe(410);
      expect(mocks.insert).not.toHaveBeenCalled();
    } finally {
      mocks.expiredPath = "";
    }
  });
  it("returns only a summary job by default and saves content before starting it", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      materialId,
      jobs: { summarize: { id: "summarize", status: "pending" } },
    });
    expect(mocks.enqueue).toHaveBeenCalledOnce();
    expect(mocks.parse).not.toHaveBeenCalled();
    await mocks.callbacks[0]();
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ full_text: "CSS는 HTML의 모양을 꾸민다." }),
    );
    expect(mocks.summarize).toHaveBeenCalledOnce();
    expect(mocks.quiz).not.toHaveBeenCalled();
    expect(mocks.markError).not.toHaveBeenCalled();
  });
  it("hands a desktop transcript to the parser, which still checks it page by page", async () => {
    const localTranscript = "=== Page 1 ===\nCSS는 HTML의 모양을 꾸민다.";
    expect((await POST(request({ localTranscript }))).status).toBe(200);
    for (const callback of mocks.callbacks) await callback();
    expect(mocks.parse).toHaveBeenCalledWith(expect.objectContaining({ ownerId, localTranscript }));
  });
  it("rejects an oversized desktop transcript before registering anything", async () => {
    const response = await POST(request({ localTranscript: "가".repeat(600_001) }));
    expect(response.status).toBe(400);
    expect(mocks.insert).not.toHaveBeenCalled();
  });
  it("honors an API caller's explicit question count", async () => {
    const response = await POST(request({ count: 20 }));
    expect((await response.json()).jobs.quiz.id).toBe("quiz");
    await mocks.callbacks[0]();
    expect(mocks.quiz).toHaveBeenCalledWith(expect.objectContaining({ requestedCount: 20 }));
  });
  it.each(["download", "parse", "save"])(
    "stops the summary job on %s failure and preserves the original",
    async (stage) => {
      if (stage === "download") mocks.download.mockRejectedValueOnce(new Error("download failed"));
      if (stage === "parse") mocks.parse.mockRejectedValueOnce(new Error("OCR unavailable"));
      if (stage === "save") mocks.saveError = { message: "database unavailable" };
      await POST(request());
      await mocks.callbacks[0]();
      expect(mocks.markError).toHaveBeenCalledOnce();
      expect(mocks.summarize).not.toHaveBeenCalled();
      expect(mocks.quiz).not.toHaveBeenCalled();
    },
  );
  it("does not execute the same generation locally when independent dispatch succeeds", async () => {
    mocks.dispatch.mockResolvedValue(true);
    await POST(request());
    await mocks.callbacks[0]();
    expect(mocks.dispatch).toHaveBeenCalledOnce();
    expect(mocks.summarize).not.toHaveBeenCalled();
    expect(mocks.quiz).not.toHaveBeenCalled();
  });
  it.each([
    { text: "=== Page 1 ===\n[unreadable: 페이지 추출 실패]", source: "pdf" },
    { text: "파일명: 원본.xyz", source: "rejected" },
    { text: "", source: "image" },
  ])("does not generate summaries or quizzes from invalid extraction: $source", async (parsed) => {
    mocks.parse.mockResolvedValueOnce(parsed);
    await POST(request());
    await mocks.callbacks[0]();
    expect(mocks.markError).toHaveBeenCalledOnce();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.summarize).not.toHaveBeenCalled();
    expect(mocks.quiz).not.toHaveBeenCalled();
  });
});

it("queues one extraction job for an exam upload and never starts a summary", async () => {
  const response = await POST(request({ type: "exam" }));
  expect(response.status).toBe(200);
  expect(mocks.enqueue).toHaveBeenCalledTimes(1);
  expect(mocks.enqueue).toHaveBeenCalledWith(
    expect.objectContaining({
      tool: "quiz",
      inputParams: expect.objectContaining({ mode: "extract-exam" }),
    }),
  );
  expect((await response.json()).jobs.summarize).toBeUndefined();
  await mocks.callbacks[0]();
  expect(mocks.summarize).not.toHaveBeenCalled();
  expect(mocks.quiz).toHaveBeenCalledWith(expect.objectContaining({ type: "exam" }));
});

describe("plan limits on upload", () => {
  it("saves the file without calling AI when this month's summaries are used up", async () => {
    allowance({ summary: 0 });
    expect((await POST(request())).status).toBe(200);
    expect(mocks.enqueue.mock.calls[0]?.[0]).toMatchObject({
      tool: "summarize",
      inputParams: { skipSummary: "quota" },
    });
    await mocks.callbacks[0]!();
    expect(mocks.update).toHaveBeenCalledWith(
      expect.objectContaining({ full_text: "CSS는 HTML의 모양을 꾸민다." }),
    );
    expect(mocks.markDone).toHaveBeenCalledWith(
      expect.objectContaining({ result: { skippedSummary: "quota" } }),
    );
    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(mocks.summarize).not.toHaveBeenCalled();
  });

  it("explains a past exam that could not be extracted, and keeps the file", async () => {
    allowance({ summary: 0 });
    expect((await POST(request({ type: "exam" }))).status).toBe(200);
    await mocks.callbacks[0]!();
    expect(mocks.markError).toHaveBeenCalledWith(
      expect.objectContaining({ errorMessage: expect.stringContaining("한도") }),
    );
    expect(mocks.quiz).not.toHaveBeenCalled();
  });

  it("makes only as many questions as are left", async () => {
    allowance({ question: 4 });
    await POST(request({ count: 10 }));
    expect(
      mocks.enqueue.mock.calls.find(([job]) => job.tool === "quiz")?.[0].inputParams.count,
    ).toBe(4);
  });

  it("counts and makes the course's saved composition, cut to what is left", async () => {
    mocks.profile.mockResolvedValue({
      questionComposition: {
        mode: "counts",
        total: 50,
        values: { "multiple-choice": 40, "short-answer": 10, essay: 0 },
      },
    });
    allowance({ question: 5 });
    await POST(request({ count: 1 }));
    expect(mocks.claim.mock.calls[0]?.[1]).toContainEqual(
      expect.objectContaining({ meter: "question", units: 50 }),
    );
    const kindCounts = { "multiple-choice": 4, "short-answer": 1, essay: 0 };
    expect(
      mocks.enqueue.mock.calls.find(([job]) => job.tool === "quiz")?.[0].inputParams,
    ).toMatchObject({ count: 5, kindCounts });
    await mocks.callbacks[0]!();
    expect(mocks.quiz).toHaveBeenCalledWith(
      expect.objectContaining({ requestedCount: 5, kindCounts }),
    );
  });

  it("records that the quiz was skipped, and keeps the saved file counted", async () => {
    allowance({ question: 0 });
    await POST(request({ count: 10 }));
    expect(mocks.enqueue).toHaveBeenCalledOnce();
    expect(mocks.enqueue.mock.calls[0]?.[0].inputParams).toMatchObject({ skipQuiz: "quota" });
    expect(mocks.keep).toHaveBeenCalledWith("material");
  });

  it("gives the claim back when the material was already registered", async () => {
    mocks.insertError = { code: "23505", message: "duplicate key" };
    mocks.reuse.mockResolvedValue({ kind: "reused", pageCount: 1, jobs: {} });
    expect((await POST(request())).status).toBe(200);
    expect(mocks.release).toHaveBeenCalledOnce();
  });
});
