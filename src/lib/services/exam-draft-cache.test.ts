import { beforeEach, expect, it, vi } from "vitest";
import { ExamItem, emptyExamProfile } from "@/lib/course-exam";
import { createExamDraftCache } from "./exam-draft-cache";

const { rows } = vi.hoisted(() => ({ rows: new Map<string, Record<string, unknown>>() }));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: () => {
      const filters = new Map<string, unknown>();
      const query = {
        select: () => query,
        eq: (key: string, value: unknown) => {
          filters.set(key, value);
          return query;
        },
        maybeSingle: async () => ({
          data: rows.get(String(filters.get("cache_key"))) ?? null,
          error: null,
        }),
        upsert: async (row: Record<string, unknown>) => {
          rows.set(String(row.cache_key), row);
          return { error: null };
        },
      };
      return query;
    },
  }),
}));
beforeEach(() => rows.clear());
it("isolates identical default and named exam drafts and never reuses expired questions", async () => {
  const profile = emptyExamProfile();
  const item = ExamItem.parse({
    number: 1,
    label: "주제 파악",
    points: 2,
    answerFormat: "short",
    sourceRequirement: "자료",
    materialIds: [],
  });
  const question = {
    id: 1,
    kind: "short-answer" as const,
    difficulty: "보통" as const,
    topic: "주제",
    stem: "제시된 글에서 중심 화제를 찾아 쓰시오.",
    answer: "공동체",
    explanation: "제시된 글 전체에서 반복하는 핵심 대상은 공동체이다.",
    evidence: "",
    exam: {
      number: 1,
      label: item.label,
      points: 2,
      answerFormat: "short" as const,
      focus: ["화제 이해"],
      checks: ["핵심어 확인"],
      sources: [],
    },
  };
  const common = createExamDraftCache("owner", "course", profile);
  const named = createExamDraftCache(
    "owner",
    "course",
    profile,
    "00000000-0000-4000-8000-000000000001",
  );
  await common.save(item, [], question, "model");
  expect(await common.load(item, [])).toMatchObject({ question });
  expect(await named.load(item, [])).toBeNull();
  // PostgreSQL JSONB can return object properties in a different order. Identical
  // teacher instructions must still reuse the verified question after a reload.
  const reordered = Object.fromEntries(Object.entries(item).reverse()) as typeof item;
  expect(await common.load(reordered, [])).toMatchObject({ question });
  expect(await common.load({ ...item, points: 3 }, [])).toBeNull();
  expect(await common.load({ ...item, label: "다른 출제 조건" }, [])).toBeNull();
  const changedProfile = createExamDraftCache("owner", "course", {
    ...profile,
    examRequest: "예시를 반드시 포함해 주세요.",
  });
  expect(await changedProfile.load(item, [])).toBeNull();
  expect(
    await common.load(item, [
      {
        materialId: "source",
        title: "자료",
        type: "lecture",
        fullText: "변경된 원문",
        pageCount: 1,
      },
    ]),
  ).toBeNull();
  for (const row of rows.values()) row.expires_at = new Date(0).toISOString();
  expect(await common.load(item, [])).toBeNull();
});

it("uses canonical nested instructions but invalidates source or rubric changes", async () => {
  const criterion = { id: "00000000-0000-4000-8000-000000000001", label: "이유", points: 2 };
  const item = ExamItem.parse({
    number: 1,
    label: "이유 설명",
    points: 2,
    answerFormat: "paragraph",
    sourceRequirement: "자료",
    materialIds: [],
    rubric: [criterion],
  });
  const cache = createExamDraftCache("owner", "course", emptyExamProfile());
  const sources = [
    {
      materialId: "source",
      title: "자료",
      type: "lecture",
      fullText: "원문 내용",
      pageCount: 1,
    },
  ];
  const question = {
    id: 1,
    kind: "essay" as const,
    difficulty: "보통" as const,
    topic: "이유",
    stem: "자료에 나온 이유를 설명하세요.",
    answer: "원문에 제시된 이유를 설명한다.",
    explanation: "자료의 논리 관계에 따라 이유를 설명해야 한다.",
    evidence: "",
    exam: {
      number: 1,
      label: item.label,
      points: 2,
      answerFormat: "paragraph" as const,
      focus: ["이유 설명"],
      checks: ["근거 연결"],
      sources: [],
      rubric: [criterion],
    },
  };
  await cache.save(item, sources, question, "model");
  const reordered = { ...item, rubric: [{ points: 2, label: "이유", id: criterion.id }] };
  expect(await cache.load(reordered, sources)).toMatchObject({ question });
  expect(await cache.load(item, [{ ...sources[0], fullText: "원문의 다른 내용" }])).toBeNull();
  expect(await cache.load(item, [{ ...sources[0], title: "변경된 자료명" }])).toBeNull();
  expect(
    await cache.load({ ...item, rubric: [{ ...criterion, label: "예시 설명" }] }, sources),
  ).toBeNull();
});
