import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: vi.fn() }));
vi.mock("@/lib/data/jobs", () => ({ getJob: vi.fn() }));

const { toolJob } = await import("./tool-conversations");

type Job = Parameters<typeof toolJob>[0];

function job(overrides: Partial<Job>): Job {
  return {
    id: "job-1",
    ownerId: "owner-1",
    materialId: null,
    tool: "presentation",
    status: "done",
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
    retryCount: 0,
    checkpointStage: "done",
    checkpointProgress: 100,
    checkpointMessage: null,
    checkpointUpdatedAt: "2026-12-09T00:00:00Z",
    ...overrides,
  } as Job;
}

describe("toolJob", () => {
  it("returns the result card payload for a finished body-draft job without a history record", () => {
    const output = { outline: [] };
    const view = toolJob(
      job({
        inputParams: {
          topic: "도서관 좌석",
          durationMin: 10,
          audience: "교수님",
          goal: "이해",
          outputMode: "draft",
          materialIds: ["m-1"],
          notes: "개인 메모",
        },
        result: { output },
      }),
    );
    expect(view.payload).toEqual({
      topic: "도서관 좌석",
      durationMin: 10,
      audience: "교수님",
      goal: "이해",
      outputMode: "draft",
      output,
    });
  });

  it("sends no payload for unfinished jobs or other tools", () => {
    expect(toolJob(job({ status: "running", result: { output: {} } })).payload).toBeNull();
    expect(toolJob(job({ tool: "exam-cram", result: { output: {} } })).payload).toBeNull();
  });

  it("keeps book review quotes with their source in the evidence", () => {
    const view = toolJob(
      job({
        tool: "book-review",
        result: {
          output: {
            paragraphs: [
              {
                role: "intro",
                text: "처음 읽었을 때 놀랐다.",
                citations: [{ sourceLabel: "내 메모 #1", quote: "작은 것이 모인다" }],
              },
            ],
          },
        },
      }),
    );
    expect(view.evidence).toContain('[출처: 내 메모 #1] "작은 것이 모인다"');
  });
});
