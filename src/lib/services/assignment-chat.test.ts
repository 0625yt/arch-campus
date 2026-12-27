import { expect, it, vi } from "vitest";
import { AssignmentChatRequest } from "@/lib/assignment-chat";
import { runAssignmentChat } from "./assignment-chat";

const { generate } = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock("@/lib/claude", () => ({
  generate,
  estimateCost: () => 0,
  getModelVendor: () => "google",
}));
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: () => ({
      insert: () => ({
        select: () => ({ single: async () => ({ data: { id: "generation" }, error: null }) }),
      }),
    }),
  }),
}));

it("grounds handoff conditions only in the instructor brief or the student, and corrects citation pages", async () => {
  const instructor = "리포트 본문은 3쪽으로 제출합니다.";
  const unrelated = "연습 문제는 기말고사 당일 제출합니다.";
  const student = "표본 수가 적어서 일반화하기 어렵다고 생각해요.";
  const falseNote = "동아리에서 실험을 세 번 했어요.";
  generate.mockResolvedValue({
    text: JSON.stringify({
      heading: "자료 비교",
      sections: [
        {
          label: "제출 요건",
          text: "리포트는 3쪽입니다.",
          extraCells: ["마감일은 안내에서 추가 확인"],
          references: [
            { sourceId: "S1-1", quote: instructor, page: 99, title: "잘못된 제목" },
            { sourceId: "S2-1", quote: instructor },
          ],
        },
      ],
      question: "마무리인데 질문을 되풀이합니다.",
      format: "checklist",
      tableHeaders: ["요구사항", "제출 조건", "다음 확인"],
      plan: {
        topic: "표본 분석",
        kind: "report",
        reportType: "분석",
        targetPages: 3,
        durationMin: null,
        guideOnly: false,
        confirmedConditions: [instructor, unrelated],
        studentNotes: [student, falseNote],
      },
    }),
    modelId: "mock",
    usage: {},
  });
  const request = AssignmentChatRequest.parse({
    mode: "finish",
    answerFormat: "table",
    messages: [{ role: "user", content: student }],
    plan: null,
    files: [
      {
        id: crypto.randomUUID(),
        title: "안내.pdf",
        role: "brief",
        fullText: `=== Page 2 ===\n${instructor}`,
      },
      {
        id: crypto.randomUUID(),
        title: "읽기.pdf",
        role: "reading",
        fullText: `=== Page 1 ===\n${unrelated}`,
      },
    ],
  });
  const reply = await runAssignmentChat("local", request);
  expect(reply.plan?.studentNotes).toEqual([student]);
  expect(reply.plan?.confirmedConditions).toEqual([instructor]);
  expect(reply.sections[0].references).toEqual([
    expect.objectContaining({ sourceId: "S1-1", title: "안내.pdf", page: 2, quote: instructor }),
  ]);
  expect(reply.question).toBe("");
  expect(reply.format).toBe("table");
  expect(reply.requestedFormat).toBe("table");
  expect(reply.tableHeaders).toEqual(["요구사항", "제출 조건", "다음 확인"]);
  expect(generate.mock.lastCall?.[0].userInput).toContain('"answerFormat":"table"');
});
