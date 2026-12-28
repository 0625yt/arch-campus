import { beforeEach, expect, it, vi } from "vitest";
import { createMemorySupabase } from "@/test/memory-supabase";

vi.mock("server-only", () => ({}));
let db = createMemorySupabase();
vi.mock("@/lib/supabase/admin", () => ({ getAdminSupabase: () => db.client }));
const { findQuestionSource } = await import("./quiz-source");

const EXAM_SOURCE = "00000000-0000-4000-8000-00000000000c";
const material = (id: string, quote: string, owner = "owner") => ({
  id,
  owner_id: owner,
  course_id: "course",
  title: `자료 ${id}`,
  full_text: `=== Page 1 ===\n머리말 문장입니다 여러분\n=== Page 2 ===\n${quote}`,
});

beforeEach(() => {
  db = createMemorySupabase({
    materials: [
      material("first", "호위 효과는 긴 작업 뒤에서 생긴다"),
      material("second", "세마포어는 정수 값을 가진다"),
      material(EXAM_SOURCE, "교착 상태의 네 가지 조건"),
      material("stranger", "다른 사람의 자료에만 있는 문장", "other"),
    ],
    quizzes: [
      {
        id: "quiz",
        owner_id: "owner",
        material_id: "first",
        course_id: "course",
        questions: [
          { id: 1, evidence: "호위 효과는 긴 작업 뒤에서 생긴다", evidencePage: 2 },
          { id: 2, evidence: "세마포어는 정수 값을 가진다", evidencePage: 2 },
          { id: 3, evidence: "다른 사람의 자료에만 있는 문장", evidencePage: 2 },
          {
            id: 4,
            evidence: "",
            exam: {
              number: 1,
              points: 5,
              label: "1번",
              answerFormat: "서술",
              sources: [{ id: EXAM_SOURCE, title: "교착", page: 2, quote: "교착 상태" }],
              focus: ["개념"],
              checks: ["조건"],
            },
          },
        ],
      },
    ],
  });
});

const find = (questionId: number, ownerId = "owner") =>
  findQuestionSource({ ownerId, quizId: "quiz", questionId });

it("finds which of the bundled materials the question was taken from", async () => {
  expect((await find(1))?.materialId).toBe("first");
  expect((await find(2))?.materialId).toBe("second");
  expect((await find(4))?.materialId).toBe(EXAM_SOURCE);
});

it("never points at another student's material or quiz", async () => {
  expect((await find(3))?.materialId).toBe("first");
  expect(await find(1, "other")).toBeNull();
});

it("leads back to the moment in the class when the question came from a recording", async () => {
  await db.client.from("materials").insert({
    ...material("class", "원형 큐는 끝과 처음을 이어 붙입니다"),
    mime_type: "text/x-lecture-transcript",
  });
  await db.client.from("lecture_recordings").insert({
    id: "lecture",
    owner_id: "owner",
    course_id: "course",
    material_id: "class",
    transcript: [
      { start: 125, text: "그럼 배열로 만들어 볼게요." },
      { start: 160, text: "원형 큐는 끝과 처음을 이어 붙입니다." },
    ],
  });
  await db.client.from("quizzes").insert({
    id: "class-quiz",
    owner_id: "owner",
    material_id: "class",
    course_id: "course",
    questions: [{ id: 1, evidence: "원형 큐는 끝과 처음을 이어 붙입니다", evidencePage: 2 }],
  });
  expect(
    await findQuestionSource({ ownerId: "owner", quizId: "class-quiz", questionId: 1 }),
  ).toMatchObject({
    materialId: "class",
    lecture: { at: 160, href: "/dashboard/study/course/lectures/lecture?t=160" },
  });
});
