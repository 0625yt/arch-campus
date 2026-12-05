import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExamItem, emptyExamProfile } from "@/lib/course-exam";
import { examPlanDigest, loadExamReview, reviewExamPlan } from "./exam-plan";

const { generate, writes, query } = vi.hoisted(() => ({
  generate: vi.fn(),
  writes: [] as unknown[],
  query: { row: null as unknown, filters: [] as Array<[string, unknown]> },
}));
vi.mock("@/lib/claude", async (original) => ({
  ...(await original<typeof import("@/lib/claude")>()),
  generate,
}));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: () => {
      const chain = {
        select: () => chain,
        eq: (k: string, v: unknown) => {
          query.filters.push([k, v]);
          return chain;
        },
        maybeSingle: async () => ({ data: query.row, error: null }),
        single: async () => ({ data: { id: "review" }, error: null }),
      };
      return {
        ...chain,
        insert: (row: unknown) => {
          writes.push(row);
          return chain;
        },
      };
    },
  }),
}));
const id = "00000000-0000-4000-8000-000000000001";
const source = {
  id,
  course_id: "course",
  title: "자료.pdf",
  type: "lecture" as const,
  full_text:
    "=== Page 1 ===\n시험 제외 부분에는 소통의 정의가 있다.\n=== Page 2 ===\n산술평균은 모든 관측값의 합을 관측값의 수로 나눈 값이다.",
  page_count: 2,
  mime_type: "application/pdf",
  readable: true,
};
const profile = {
  ...emptyExamProfile(),
  totalPoints: 2,
  items: [
    ExamItem.parse({
      number: 1,
      label: "산술평균 계산하기",
      points: 2,
      answerFormat: "short",
      sourceRequirement: "2쪽",
      materialIds: [id],
      sourceRanges: [{ materialId: id, fromPage: 2, toPage: 2 }],
    }),
  ],
};
beforeEach(() => {
  generate.mockReset();
  writes.length = 0;
  query.row = null;
  query.filters = [];
});
describe("source preflight trust boundaries", () => {
  it("invalidates review digests on source, page, rubric or request changes, not revision-only saves", () => {
    const digest = examPlanDigest(profile, [source]);
    expect(examPlanDigest({ ...profile, revision: 10 }, [source])).toBe(digest);
    const reordered = Object.fromEntries(Object.entries(profile).reverse()) as typeof profile;
    reordered.items = profile.items.map(
      (item) => Object.fromEntries(Object.entries(item).reverse()) as typeof item,
    );
    expect(examPlanDigest(reordered, [source])).toBe(digest);
    expect(
      examPlanDigest(profile, [{ ...source, full_text: `${source.full_text}\n수정` }]),
    ).not.toBe(digest);
    expect(examPlanDigest({ ...profile, examRequest: "조건 변경" }, [source])).not.toBe(digest);
    expect(
      examPlanDigest({ ...profile, items: [{ ...profile.items[0], sourceRanges: [] }] }, [source]),
    ).not.toBe(digest);
  });
  it.each(["outside-page", "duplicate", "missing"])(
    "never accepts an ungrounded preflight verdict (%s)",
    async (mode) => {
      const row = {
        number: 1,
        status: "supported",
        reason: "자료가 있음",
        materialId: id,
        quote: "시험 제외 부분에는 소통의 정의가 있다.",
      };
      generate.mockResolvedValue({
        text: JSON.stringify({
          rows: mode === "missing" ? [] : mode === "duplicate" ? [row, row] : [row],
        }),
        modelId: "claude-haiku-4-5",
        usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheCreationTokens: 0 },
      });
      const reviewed = await reviewExamPlan("owner", "course", profile, [source]);
      expect(reviewed.report.rows[0].status).not.toBe("supported");
      expect(generate.mock.calls[0][0].userInput).not.toContain("시험 제외 부분");
      expect(writes).toHaveLength(1);
    },
  );
  it("uses a validated source-block reference to return verbatim source text", async () => {
    generate.mockImplementation(async (input) => {
      const { items, sources } = JSON.parse(input.userInput);
      expect(items[0].number).toBe(1);
      expect(items[0].sourceKeys).toContain(sources[0].key);
      expect(items[0]).not.toHaveProperty("item");
      const block = sources[0].blocks.find((b: { text: string }) => b.text.includes("산술평균"));
      return {
        text: JSON.stringify({
          rows: [
            {
              number: 1,
              status: "supported",
              reason: "산술평균 원리 확인",
              materialId: id,
              segmentId: block.segmentId,
              quote: "의역된 문구",
            },
          ],
        }),
        modelId: "claude-haiku-4-5",
        usage: { inputTokens: 100, outputTokens: 20, cacheReadTokens: 0, cacheCreationTokens: 0 },
      };
    });
    const reviewed = await reviewExamPlan("owner", "course", profile, [source]);
    expect(reviewed.report.rows[0]).toMatchObject({
      status: "supported",
      quote: "산술평균은 모든 관측값의 합을 관측값의 수로 나눈 값이다.",
    });
    expect(generate).toHaveBeenCalledTimes(1);
  });
  it.each(["supported", "partial"] as const)(
    "repairs a quote only inside the same scope and preserves the initial %s status",
    async (status) => {
      const usage = {
        inputTokens: 100,
        outputTokens: 20,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
      };
      generate
        .mockResolvedValueOnce({
          text: JSON.stringify({
            rows: [
              {
                number: 1,
                status,
                reason: "산술평균 원리 확인",
                materialId: id,
                quote: "산술평균은 전체 합을 개수로 나눈다.",
              },
            ],
          }),
          modelId: "claude-haiku-4-5",
          usage,
        })
        .mockResolvedValueOnce({
          text: JSON.stringify({
            quote: "산술평균은 모든 관측값의 합을 관측값의 수로 나눈 값이다.",
            sourceSufficient: true,
            reason: "연속된 원문 확인",
          }),
          modelId: "claude-haiku-4-5",
          usage,
        });
      const reviewed = await reviewExamPlan("owner", "course", profile, [source]);
      expect(reviewed.report.rows[0]).toMatchObject({
        status,
        quote: "산술평균은 모든 관측값의 합을 관측값의 수로 나눈 값이다.",
      });
      expect(generate).toHaveBeenCalledTimes(2);
      expect(writes[0]).toMatchObject({ input_tokens: 200, output_tokens: 40 });
    },
  );
  it("rejects expired or mismatched stored review records and scopes the lookup to the owner", async () => {
    query.row = {
      status: "ok",
      payload: {
        examPreflight: {
          courseId: "course",
          digest: "digest",
          expiresAt: Date.now() + 1000,
          report: { rows: [] },
        },
      },
    };
    await expect(loadExamReview("owner", "course", "review", "different")).rejects.toThrow(
      "바뀌었거나",
    );
    expect(query.filters).toContainEqual(["owner_id", "owner"]);
    await expect(loadExamReview("owner", "other-course", "review", "digest")).rejects.toThrow();
    query.row = {
      status: "ok",
      payload: {
        examPreflight: {
          courseId: "course",
          digest: "digest",
          expiresAt: Date.now() - 1,
          report: { rows: [] },
        },
      },
    };
    await expect(loadExamReview("owner", "course", "review", "digest")).rejects.toThrow();
  });
});
