import { describe, expect, it, vi } from "vitest";
import { MODELS } from "@/lib/claude";
import { PROMPT_QUALITY_FIXTURES } from "./fixtures/prompt-quality";

const { logGenerationMock } = vi.hoisted(() => ({
  // generation-log inserts with .select("id").single(); plain awaits still resolve too.
  logGenerationMock: vi.fn((_row: Record<string, unknown>) => {
    const done = Promise.resolve({ data: { id: "synthetic" }, error: null });
    return Object.assign(done, { select: () => ({ single: () => done }) });
  }),
}));

// Real generation and service validation; replace only persistence. Synthetic inputs only.
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({ from: () => ({ insert: logGenerationMock }) }),
}));

import { runBookReview } from "@/lib/services/book-review";
import { runExamCram } from "@/lib/services/exam-cram";
import { runPresentation } from "@/lib/services/presentation";
import { runReportChecklist } from "@/lib/services/report-checklist";
import { runReportStructure } from "@/lib/services/report-structure";

const fixture = PROMPT_QUALITY_FIXTURES[1];
const materials = [{ id: "synthetic-cs", title: fixture.title, fullText: fixture.source }];

describe.skipIf(process.env.RUN_WIZARD_UPGRADE_EVAL !== "1")(
  "wizard upgrade service checks",
  () => {
    it.each(["presentation", "report"] as const)(
      "%s grounds a draft and rubric in eight selected materials",
      async (tool) => {
        const source = Array.from({ length: 8 }, (_, index) => ({
          id: `synthetic-${index}`,
          title: `탐색 성능 실험 ${index + 1}`,
          fullText: `=== Page 1 ===\n실험 ${index + 1}의 테스트 입력은 정렬된 정수 ${1000 * (index + 1)}개였다.\n=== Page 2 ===\n정렬 배열에서 이진 탐색은 ${10 + index}회의 비교로 대상을 찾았다. 선형 탐색은 ${200 + index * 13}회를 비교했다. 정렬 전처리 비용은 이 측정에 포함하지 않았다.`,
        }));
        const input = {
          ownerId: "synthetic",
          topic: "정렬 배열에서 이진 탐색과 선형 탐색 비교",
          audience: "교수님" as const,
          constraints: "비교 횟수를 제시할 것. 정렬 전처리 비용의 한계를 논할 것.",
          notes:
            "비교 횟수만 보면 이진 탐색이 유리하지만 정렬 전처리 시간을 빼면 전체 비용에 대해 결론을 내리기 어렵다고 판단했다.",
          materials: source,
        };
        const result =
          tool === "presentation"
            ? await runPresentation({ ...input, durationMin: 5, goal: "이해" })
            : await runReportStructure({ ...input, targetPages: 3, reportType: "비교" });
        expect(
          result,
          JSON.stringify({
            result,
            diagnostic: logGenerationMock.mock.lastCall?.[0]?.error_message,
          }),
        ).toMatchObject({ ok: true });
        if (!result.ok) return;
        const output = result.output;
        expect("rejected" in output && output.rejected === true).toBe(false);
        if ("rejected" in output && output.rejected) return;
        const parts = "outline" in output ? output.outline : output.sections;
        expect(parts.filter((part) => part.draft).length).toBeGreaterThanOrEqual(2);
        expect(output.rubricChecks?.length).toBeGreaterThanOrEqual(2);
        for (const part of parts) {
          for (const ref of part.references ?? []) {
            const original = source.find((item) => item.id === ref.materialId);
            expect(original?.fullText).toContain(ref.quote);
            expect(ref.page).toBeGreaterThanOrEqual(1);
          }
        }
      },
      120_000,
    );

    it("keeps the single condition from a short assignment notice", async () => {
      const notice = "이번 학기 수업 성찰문 제출은 반드시 PDF 파일로만 받아요.";
      const result = await runReportChecklist({
        ownerId: "synthetic",
        assignmentTitle: "수업 성찰문",
        noticeText: notice,
        dueAt: null,
        extraNotes: "마감: 미정. 개인 메모에 적어 둔 10쪽은 다른 과제 분량.",
      });
      expect(
        result,
        JSON.stringify({ result, diagnostic: logGenerationMock.mock.lastCall?.[0]?.error_message }),
      ).toMatchObject({ ok: true });
      if (!result.ok) return;
      expect(result.output.rejected).not.toBe(true);
      if (result.output.rejected) return;
      expect(result.output.requirements).toHaveLength(1);
      expect(notice).toContain(result.output.requirements[0].quote);
      expect(result.output.requirements[0].title).toContain("PDF");
    }, 120_000);

    it("cram plan validates source IDs, evidence and available time", async () => {
      logGenerationMock.mockClear();
      const result = await runExamCram({
        ownerId: "synthetic",
        subject: "탐색과 동기화",
        remainingMin: 120,
        materials,
      });
      expect(
        result,
        JSON.stringify({
          result,
          diagnostics: logGenerationMock.mock.calls.map(([row]) => row.error_message),
        }),
      ).toMatchObject({
        ok: true,
        modelId: MODELS.geminiHelium,
      });
      if (result.ok) expect(result.output.rejected).not.toBe(true);
    }, 120_000);

    it("book review validates student note quotations and structure", async () => {
      const result = await runBookReview({
        ownerId: "synthetic",
        bookTitle: "가상의 도서관 이야기",
        bookAuthor: "가상 작가",
        notes: [
          "주인공은 오래된 도서관에서 이웃들의 편지를 정리하며 서로 다른 기억을 발견한다.",
          "마지막에 편지를 돌려주는 장면에서 기록을 소유하는 일과 공유하는 일이 다르다고 느꼈다.",
        ],
        lengthHint: "short",
      });
      expect(result, JSON.stringify(result)).toMatchObject({
        ok: true,
        modelId: MODELS.geminiHelium,
      });
    }, 120_000);
  },
);
