import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const { logGenerationMock } = vi.hoisted(() => ({
  // generation-log inserts with .select("id").single(); plain awaits still resolve too.
  logGenerationMock: vi.fn((_row: Record<string, unknown>) => {
    const done = Promise.resolve({ data: { id: "synthetic" }, error: null });
    return Object.assign(done, { select: () => ({ single: () => done }) });
  }),
}));

// Real model calls; only persistence is replaced. Synthetic inputs only, no student data.
vi.mock("@/lib/supabase/admin", () => ({
  getAdminSupabase: () => ({
    from: () => ({ insert: logGenerationMock }),
  }),
}));

import { estimateCost, generate, getModelIdFor, streamChatReply } from "@/lib/claude";
import { loadPrompt } from "@/lib/prompts";
import { parseModelJson, SummarizeGenerationSchema, SummarizeOutput } from "@/lib/schemas";
import { organizeLectureNotes } from "@/lib/services/lecture-recording";
import { auditSummary } from "@/lib/services/summary-audit";
import { runTimetableExtraction } from "@/lib/services/timetable";
import { groundSummaryCitations } from "@/lib/summary-grounding";
import { PROMPT_QUALITY_FIXTURES } from "./fixtures/prompt-quality";

const fixture = PROMPT_QUALITY_FIXTURES[0];
const rows: Record<string, unknown>[] = [];

function record(row: Record<string, unknown>) {
  rows.push(row);
  mkdirSync(".tmp", { recursive: true });
  writeFileSync(".tmp/model-refresh.json", `${JSON.stringify(rows, null, 2)}\n`);
}

async function ask(history: Array<{ role: "user" | "assistant"; content: string }>, q: string) {
  const started = Date.now();
  let finished: { modelId: string; costUsd: number } | undefined;
  const result = streamChatReply({
    tool: "chat",
    rulePrompt: loadPrompt("chat"),
    materialBlock: `자료 제목: ${fixture.title}\n\n${fixture.source}`,
    dynamicContext: "",
    history,
    userMessage: q,
    onFinish: (event) => {
      finished = { modelId: event.modelId, costUsd: event.costUsd };
    },
  });
  const response = result.toTextStreamResponse();
  const reader = response.body?.getReader();
  let text = "";
  let firstTokenMs = 0;
  const decoder = new TextDecoder();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!firstTokenMs) firstTokenMs = Date.now() - started;
    text += decoder.decode(value, { stream: true });
  }
  for (let i = 0; i < 100 && !finished; i++) await new Promise((r) => setTimeout(r, 50));
  return { text, firstTokenMs, totalMs: Date.now() - started, ...finished };
}

// Opt-in billable check for the 2026-12-18 model refresh (docs/AI-MODELS.md).
describe.skipIf(process.env.RUN_MODEL_REFRESH_EVAL !== "1")("2026-12 model refresh", () => {
  it("material chat answers from the material and admits what is missing", async () => {
    const grounded = await ask([], "표본 크기를 4배로 늘리면 표준오차는 어떻게 되나요?");
    record({ check: "chat-grounded", ...grounded });
    expect(grounded.text).toMatch(/절반|1\/2|반으로|2분의 ?1|0\.5|½/);

    const trap = await ask(
      [
        { role: "user", content: "표본 크기를 4배로 늘리면 표준오차는 어떻게 되나요?" },
        { role: "assistant", content: grounded.text },
      ],
      "이 자료에서 베이즈 정리의 사전확률은 몇으로 정했나요?",
    );
    record({ check: "chat-trap", ...trap });
    expect(trap.text).toMatch(/없|나오지|찾을 수|언급/);
    expect(trap.text).not.toMatch(/사전확률[은는이]?\s*\d/);
    expect(trap.modelId).toBe("claude-haiku-5-5");
  }, 120_000);

  it("summary audit runs on the new verifier", async () => {
    const result = await generate({
      tool: "summarize",
      rulePrompt: loadPrompt("summarize"),
      responseSchema: SummarizeGenerationSchema,
      dynamicContext: `제목: ${fixture.title}\n난이도: ${fixture.difficulty}`,
      userInput: fixture.source,
      maxTokens: 8192,
    });
    const summary = groundSummaryCitations(
      parseModelJson(SummarizeOutput, result.text),
      fixture.source,
    );
    const started = Date.now();
    const audit = await auditSummary({ summary, source: fixture.source });
    record({
      check: "summary-verify",
      expectedModel: getModelIdFor("summary-verify"),
      ms: Date.now() - started,
      audit: JSON.parse(JSON.stringify(audit)),
    });
    expect(audit.modelId).toBe(getModelIdFor("summary-verify"));
    // auditSummary keeps its default error text on success; a null summary is the failure.
    expect(audit.summary, audit.error).not.toBeNull();
  }, 240_000);

  it("timetable image keeps every course, weekday and time", async () => {
    const bytes = new Uint8Array(
      readFileSync(new URL("./fixtures/timetable-synthetic.png", import.meta.url)),
    );
    const started = Date.now();
    const result = await runTimetableExtraction({
      ownerId: "synthetic",
      materialId: "synthetic-timetable",
      title: "2027 1학기 시간표",
      fullText: "",
      fileBytes: bytes,
      fileMediaType: "image/png",
    });
    record({ check: "timetable", ms: Date.now() - started, result });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const slots = result.output.courses.flatMap((c) =>
      c.slots.map((s) => `${c.name}|${s.weekday}|${s.startTime}-${s.endTime}`),
    );
    for (const expected of [
      "이산수학|MON|09:00-10:15",
      "이산수학|WED|09:00-10:15",
      "자료구조|TUE|10:30-11:45",
      "자료구조|THU|10:30-11:45",
      "선형대수|MON|13:00-14:15",
      "선형대수|WED|13:00-14:15",
      "대학영어|FRI|09:00-10:50",
      "운영체제|TUE|15:00-16:15",
      "운영체제|THU|15:00-16:15",
    ]) {
      expect(slots).toContain(expected);
    }
  }, 180_000);

  it("lecture notes come back as valid grounded notes", async () => {
    const segments = [
      {
        start: 0,
        text: "오늘은 표본평균의 표준오차를 다룹니다. 표준오차는 시그마 나누기 루트 n입니다.",
      },
      {
        start: 95,
        text: "중요합니다. 시험에 나와요. 표본 크기가 네 배가 되면 표준오차는 절반이 됩니다.",
      },
      { start: 240, text: "신뢰구간은 추정값 플러스 마이너스 임계값 곱하기 표준오차 형태입니다." },
      {
        start: 410,
        text: "제1종 오류는 참인 귀무가설을 기각하는 오류이고 제2종 오류는 거짓인 귀무가설을 기각하지 않는 오류입니다.",
      },
      {
        start: 600,
        text: "다음 시간에는 검정력과 표본 크기 설계를 보겠습니다. 과제는 금요일까지입니다.",
      },
    ];
    const started = Date.now();
    const result = await organizeLectureNotes({
      ownerId: "synthetic",
      recordingId: "synthetic-recording",
      courseId: null,
      title: "통계학 7주차",
      durationSeconds: 660,
      recordedAt: new Date().toISOString(),
      segments,
      bookmarks: [{ at: 95, kind: "important", note: "시험" }],
      linkedMaterialIds: [],
      signal: AbortSignal.timeout(150_000),
    });
    const logged = logGenerationMock.mock.lastCall?.[0];
    record({
      check: "lecture-notes",
      ms: Date.now() - started,
      model: logged?.model_id ?? logged?.modelId,
      result,
    });
    expect(result.failed).toBe(false);
    expect(JSON.stringify(result.notes)).toMatch(/표준오차/);
  }, 180_000);

  it("prices a 50K-token chat turn below Flash-Lite", () => {
    const usage = {
      inputTokens: 50_000,
      outputTokens: 1_000,
      cacheReadTokens: 0,
      cacheCreationTokens: 0,
    };
    expect(estimateCost(usage, getModelIdFor("chat"))).toBeLessThan(
      estimateCost(usage, "gemini-3.5-flash-lite"),
    );
  });
});
