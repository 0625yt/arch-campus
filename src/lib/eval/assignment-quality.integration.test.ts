import { mkdirSync, writeFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { runPresentation } from "@/lib/services/presentation";
import { type ReportType, runReportStructure } from "@/lib/services/report-structure";

vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({ from: () => ({ insert: async () => ({ error: null }) }) }),
}));

const cases: {
  id: string;
  type: ReportType;
  topic: string;
  rubric: string;
  notes: string;
  evidence: string[];
}[] = [
  {
    id: "argument",
    type: "주장",
    topic: "대학 도서관 좌석 예약 노쇼 완화",
    rubric:
      "주장을 서론에서 밝힌다. 두 가지 안을 같은 기준으로 비교한다. 시행의 부작용과 대응책을 제시한다.",
    notes:
      "나는 전면 예약보다 혼잡 시간대에만 예약을 유지하자는 입장이다. 좌석 접근성과 관리 부담을 비교 기준으로 삼고 싶다.",
    evidence: [
      "4월 평일 5일간 관찰한 결과 18시 이후 예약 80건 중 19건은 시작 후 30분 동안 사용되지 않았다.",
      "현장 등록으로 운영한 오전 시간대에는 방문자 45명 중 8명이 빈자리를 찾지 못했다. 같은 시간대의 예약 방식 자료는 없다.",
      "대안 A는 10분 미입실 시 자동 반환이다. 대안 B는 저녁 혼잡 시간에만 예약을 적용한다. 이동이 느린 이용자는 유예 시간이 필요하다.",
    ],
  },
  {
    id: "lab",
    type: "실험 보고",
    topic: "단열재 종류에 따른 15분 후 온도 변화",
    rubric:
      "변인과 재현 가능한 절차를 명시한다. 단위를 포함해 표를 만든다. 반복 측정 수와 온도계 불확실성을 논의한다.",
    notes:
      "종이와 펠트를 비교했다. 펠트가 덜 식었지만 반복이 1회라 재료 차이를 일반화할 수 없다고 생각한다.",
    evidence: [
      "같은 용기 두 개에 60°C 물을 200mL씩 넣고 용기 옆면에 종이와 펠트를 각각 5mm 두께로 감쌌다. 실내는 22°C였다.",
      "15분 후 종이 용기의 물은 47°C, 펠트 용기의 물은 51°C였다. 온도계 분해능은 1°C이며 측정은 재료마다 한 번씩이었다.",
      "용기 입구의 열 손실은 통제하지 않았다. 온도계의 기기 교정 여부는 기록되지 않았다.",
    ],
  },
  {
    id: "case",
    type: "프로젝트 제안",
    topic: "학내 분리배출 표지 개선 시범사업",
    rubric:
      "문제와 지표를 정의한다. 현장 관찰 데이터에 근거해 대안을 비교한다. 실행 일정과 판단 기준을 제안한다.",
    notes:
      "나는 전면 교체 전 학생회관 2층에서만 그림 표지를 시험하고 싶다. 같은 요일과 시간대에 비교해야 한다.",
    evidence: [
      "월요일 점심 30분 관찰에서 학생회관 2층 수거함 42건 중 12건이 잘못 분류됐다.",
      "혼입 유형은 내용물이 남은 컵 7건과 일반 쓰레기 5건이었다. 방문자 인터뷰는 실시하지 않았다.",
      "관리 인력은 기존 청소 시간에 관찰을 10분 추가할 수 있다. 전체 건물 표지 교체 예산은 확정되지 않았다.",
    ],
  },
];
const run = it.skipIf(process.env.RUN_ASSIGNMENT_QUALITY !== "1");
run.each(cases)(
  "$id real report",
  async (fixture) => {
    const materials = fixture.evidence.map((line, i) => ({
      id: `src-${i}`,
      title: `관찰 기록 ${i + 1}`,
      fullText: `=== Page ${i + 1} ===\n${line}`,
    }));
    const args = {
      ownerId: "synthetic",
      topic: fixture.topic,
      audience: "교수님" as const,
      constraints: fixture.rubric,
      notes: fixture.notes,
      materials,
    };
    const result = await runReportStructure({ ...args, targetPages: 3, reportType: fixture.type });
    mkdirSync(".tmp/assignment-quality", { recursive: true });
    writeFileSync(
      `.tmp/assignment-quality/${process.env.ASSIGNMENT_RUN ?? "latest"}-${fixture.id}.json`,
      JSON.stringify(result, null, 2),
    );
    expect(result).toMatchObject({ ok: true });
    if (!result.ok) return;
    const output = result.output;
    expect(output.rejected).not.toBe(true);
    if (output.rejected) return;
    expect(output.sections.filter((section) => section.draft).length).toBeGreaterThanOrEqual(2);
    expect(
      output.sections.reduce((total, section) => total + section.estimatedPages, 0),
    ).toBeCloseTo(3);
    expect(output.rubricChecks?.length).toBeGreaterThanOrEqual(3);
    if (fixture.id === "lab") {
      expect(output.sections.map((section) => section.table).filter(Boolean)).toEqual([
        expect.objectContaining({
          rows: expect.arrayContaining([
            ["종이", "47°C"],
            ["펠트", "51°C"],
          ]),
        }),
      ]);
    }
  },
  130_000,
);

run(
  "real research presentation",
  async () => {
    const fixture = cases[1];
    const materials = fixture.evidence.map((line, i) => ({
      id: `src-${i}`,
      title: `실험 기록 ${i + 1}`,
      fullText: `=== Page ${i + 1} ===\n${line}`,
    }));
    const result = await runPresentation({
      ownerId: "synthetic",
      topic: fixture.topic,
      audience: "교수님",
      durationMin: 5,
      slideCount: 6,
      goal: "이해",
      constraints: fixture.rubric,
      notes: fixture.notes,
      materials,
    });
    mkdirSync(".tmp/assignment-quality", { recursive: true });
    writeFileSync(
      `.tmp/assignment-quality/${process.env.ASSIGNMENT_RUN ?? "latest"}-slides.json`,
      JSON.stringify(result, null, 2),
    );
    expect(result).toMatchObject({ ok: true });
    if (!result.ok) return;
    expect(result.output.outline).toHaveLength(6);
    expect(result.output.outline.reduce((total, slide) => total + slide.estimatedSec, 0)).toBe(300);
    expect(
      result.output.outline.some((slide) => slide.table?.rows.some((row) => row.includes("51°C"))),
    ).toBe(true);
  },
  130_000,
);
