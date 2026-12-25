import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JobView } from "@/lib/data/jobs";

const mocks = vi.hoisted(() => ({
  extract: vi.fn(),
  profile: vi.fn(),
  exam: vi.fn(),
  claim: vi.fn(),
  reserve: vi.fn(),
  checkpoint: vi.fn(),
  done: vi.fn(),
  error: vi.fn(),
  summary: vi.fn(),
  quiz: vi.fn(),
  materials: vi.fn(),
}));
vi.mock("@/lib/services/exam-extract", () => ({ runExamExtract: mocks.extract }));
vi.mock("@/lib/services/course-exam", () => ({ runCourseExamJob: mocks.exam }));
vi.mock("@/lib/data/jobs", () => ({
  markJobRunning: mocks.claim,
  recordJobCheckpoint: mocks.checkpoint,
  markJobDone: mocks.done,
  markJobError: mocks.error,
}));
vi.mock("@/lib/data/course-exams", () => ({
  getExamProfile: mocks.profile,
}));
vi.mock("@/lib/data/ai-usage", () => ({ reserveMonthlyAiBudget: mocks.reserve }));
vi.mock("@/lib/services/summarize", () => ({ runSummarize: mocks.summary }));
vi.mock("@/lib/services/quiz", () => ({ runQuizGeneration: mocks.quiz }));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        in: mocks.materials,
      };
      return query;
    },
  }),
}));

import { runRecoveredMaterialJob } from "./recover-material-job";

const job: JobView = {
  id: "job",
  ownerId: "owner",
  materialId: "primary",
  tool: "summarize",
  status: "pending",
  inputParams: {},
  result: null,
  errorMessage: null,
  modelId: null,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheCreationTokens: 0,
  costUsd: 0,
  generationId: null,
  retryCount: 1,
  checkpointStage: "retry-queued",
  checkpointProgress: 0,
  checkpointMessage: null,
  checkpointUpdatedAt: "2026-10-03T00:00:00Z",
  createdAt: "2026-10-03T00:00:00Z",
  startedAt: null,
  finishedAt: null,
};
const execution = { jobId: "job", ownerId: "owner", retryCount: 1 };
const primary = {
  id: "primary",
  course_id: "course",
  title: "가상 강의",
  type: "lecture",
  full_text: "가상 자료 본문",
  page_count: 1,
  mime_type: "text/plain",
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.profile.mockResolvedValue({
    defaultRequest: "저장된 과목 요청",
    questionComposition: null,
  });
  mocks.claim.mockResolvedValue(true);
  mocks.reserve.mockResolvedValue({ allowed: true });
  mocks.checkpoint.mockResolvedValue(true);
  mocks.materials.mockResolvedValue({ data: [primary], error: null });
  mocks.summary.mockResolvedValue({
    ok: true,
    summary: { keywords: [] },
    modelId: "fixture",
    usage: {},
    costUsd: 0,
  });
  mocks.quiz.mockResolvedValue({
    ok: true,
    quizId: "quiz",
    quality: {},
    modelId: "fixture",
    usage: {},
    costUsd: 0,
  });
});

describe("recovered material execution", () => {
  it("skips budget and AI when another callback already owns the job", async () => {
    mocks.claim.mockResolvedValue(false);
    await runRecoveredMaterialJob(job);
    expect(mocks.claim).toHaveBeenCalledWith(execution);
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.summary).not.toHaveBeenCalled();
    expect(mocks.quiz).not.toHaveBeenCalled();
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it("does not reserve cost for a deleted source", async () => {
    mocks.materials.mockResolvedValue({ data: [], error: null });
    await runRecoveredMaterialJob(job);
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.summary).not.toHaveBeenCalled();
    expect(mocks.error).toHaveBeenCalledWith(expect.objectContaining(execution));
  });

  it("stops before reserving or generating if its checkpoint is rejected", async () => {
    mocks.checkpoint.mockResolvedValue(false);
    await runRecoveredMaterialJob(job);
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.summary).not.toHaveBeenCalled();
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it("closes an own-AI upload without reserving budget or calling a model", async () => {
    await runRecoveredMaterialJob({ ...job, inputParams: { skipSummary: "own-ai" } });
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.summary).not.toHaveBeenCalled();
    expect(mocks.done).toHaveBeenCalledWith(
      expect.objectContaining({ ...execution, result: { skippedSummary: "own-ai" } }),
    );
  });

  it("records a budget denial against the retry and makes no AI call", async () => {
    mocks.reserve.mockResolvedValue({ allowed: false });
    await runRecoveredMaterialJob(job);
    expect(mocks.summary).not.toHaveBeenCalled();
    expect(mocks.quiz).not.toHaveBeenCalled();
    expect(mocks.error).toHaveBeenCalledWith(
      expect.objectContaining({ ...execution, errorMessage: expect.stringContaining("월간 AI") }),
    );
  });

  it("resumes a summary and fences every checkpoint and completion to the retry", async () => {
    await runRecoveredMaterialJob(job);
    expect(mocks.reserve).toHaveBeenCalledTimes(1);
    expect(mocks.summary).toHaveBeenCalledWith(
      expect.objectContaining({
        materialId: "primary",
        fullText: primary.full_text,
        jobExecution: execution,
      }),
    );
    for (const [checkpoint] of mocks.checkpoint.mock.calls)
      expect(checkpoint).toMatchObject(execution);
    expect(mocks.done).not.toHaveBeenCalled();
  });

  it("resumes a quiz from the saved options and keeps the primary material first", async () => {
    const extra = { ...primary, id: "extra" };
    mocks.materials.mockResolvedValue({ data: [extra, primary], error: null });
    await runRecoveredMaterialJob({
      ...job,
      tool: "quiz",
      inputParams: {
        extraMaterialIds: ["extra"],
        count: 6,
        kinds: ["essay"],
        difficulty: "어려움",
        scope: "1장",
      },
    });
    const input = mocks.quiz.mock.calls[0][0];
    expect(input.materials.map((material: { materialId: string }) => material.materialId)).toEqual([
      "primary",
      "extra",
    ]);
    expect(input).toMatchObject({
      requestedCount: 6,
      kinds: ["essay"],
      difficulty: "어려움",
      scope: "1장",
      jobExecution: execution,
    });
    expect(mocks.done).not.toHaveBeenCalled();
  });

  it("does not complete a retry when the execution ended during generation", async () => {
    mocks.summary.mockImplementation(async () => {
      mocks.checkpoint.mockResolvedValue(false);
      return { ok: true, summary: {}, modelId: "fixture", usage: {}, costUsd: 0 };
    });
    await runRecoveredMaterialJob(job);
    expect(mocks.done).not.toHaveBeenCalled();
    expect(mocks.error).not.toHaveBeenCalled();
  });
});

it("restores the professor exam snapshot through its own runner", async () => {
  const examJob = { ...job, tool: "quiz", inputParams: { courseExamProfile: { revision: 7 } } };
  await runRecoveredMaterialJob(examJob);
  expect(mocks.exam).toHaveBeenCalledWith(examJob);
  expect(mocks.claim).not.toHaveBeenCalled();
  expect(mocks.quiz).not.toHaveBeenCalled();
});

it("recovers an exact count snapshot even if course defaults later change", async () => {
  mocks.profile.mockResolvedValue({
    defaultRequest: "바뀐 요청",
    questionComposition: {
      mode: "counts",
      total: 1,
      values: { "multiple-choice": 1, "short-answer": 0, essay: 0 },
    },
  });
  await runRecoveredMaterialJob({
    ...job,
    tool: "quiz",
    inputParams: {
      count: 20,
      kinds: ["multiple-choice", "essay"],
      kindCounts: { "multiple-choice": 10, "short-answer": 0, essay: 10 },
      examInstruction: "이전 요청",
    },
  });
  expect(mocks.quiz).toHaveBeenCalledWith(
    expect.objectContaining({
      requestedCount: 20,
      kindCounts: { "multiple-choice": 10, "short-answer": 0, essay: 10 },
      examInstruction: "이전 요청",
    }),
  );
});
it("preserves explicit composition opt-out during recovery", async () => {
  mocks.profile.mockResolvedValue({
    defaultRequest: "요청",
    questionComposition: {
      mode: "counts",
      total: 20,
      values: { "multiple-choice": 10, "short-answer": 0, essay: 10 },
    },
  });
  await runRecoveredMaterialJob({
    ...job,
    tool: "quiz",
    inputParams: { count: 3, kinds: ["essay"], kindCounts: null },
  });
  expect(mocks.quiz).toHaveBeenCalledWith(
    expect.objectContaining({ requestedCount: 3, kinds: ["essay"], kindCounts: undefined }),
  );
});

it("extracts every past-paper item regardless of normal course composition or count", async () => {
  mocks.materials.mockResolvedValue({ data: [{ ...primary, type: "exam" }], error: null });
  mocks.extract.mockResolvedValue({
    ok: true,
    quizId: "originals",
    result: { questions: Array(48).fill({}) },
    modelId: "local/past-exam-v1",
    usage: {},
    costUsd: 0,
  });
  await runRecoveredMaterialJob({
    ...job,
    tool: "quiz",
    inputParams: { count: 10, mode: "extract-exam" },
  });
  expect(mocks.extract).toHaveBeenCalledWith(
    expect.objectContaining({ materialId: "primary", jobExecution: { id: "job", retryCount: 1 } }),
  );
  expect(mocks.profile).not.toHaveBeenCalled();
  expect(mocks.quiz).not.toHaveBeenCalled();
  expect(mocks.summary).not.toHaveBeenCalled();
  expect(mocks.done).toHaveBeenCalledWith(
    expect.objectContaining({
      ...execution,
      result: expect.objectContaining({ quizId: "originals" }),
    }),
  );
});
