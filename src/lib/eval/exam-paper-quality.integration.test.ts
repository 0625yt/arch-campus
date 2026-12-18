import { mkdirSync, writeFileSync } from "node:fs";
import katex from "katex";
import "katex/contrib/mhchem";
import { describe, expect, it, vi } from "vitest";

/**
 * Exam-paper quality harness: real model calls on several subjects.
 *
 * For each source and effort it runs the production pipeline (generateExamPaper: draft →
 * server checks → evidence → independent re-solve) and records what a student would get:
 * blanks kept, drop reasons, server-checked share, re-solve disagreement, format mix, worked
 * steps and trap notes, math that KaTeX cannot render, keys that do not grade as correct,
 * cost (USD and KRW) and latency. The full papers are saved next to the summary for reading.
 *
 * Synthetic notes by default (fixtures/exam-paper-sources.ts). Real materials can be added:
 *   EXAM_PAPER_EVAL_MATERIAL_IDS=<uuid>,<uuid>  (loaded with the service role from .env.local)
 * Other knobs: EXAM_PAPER_EVAL_ONLY=discrete,python  EXAM_PAPER_EVAL_EFFORTS=low,medium
 *   EXAM_PAPER_EVAL_COUNT=10
 *
 * Run (needs .env.local with model keys):
 *   npm run test:exam-paper-live
 * Output: .tmp/exam-paper-eval/summary.json and one <source>-<effort>.json per run.
 */

const shouldRun = process.env.RUN_EXAM_PAPER_EVAL === "1";

// Capture every raw model reply so a failed or empty paper can be diagnosed afterwards.
const { captured } = vi.hoisted(() => ({
  captured: [] as Array<{
    tool: string;
    text?: string;
    error?: string;
    finishReason?: string;
    outputTokens?: number;
    ms: number;
  }>,
}));
vi.mock("@/lib/claude", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/claude")>();
  return {
    ...actual,
    generate: async (args: Parameters<typeof actual.generate>[0]) => {
      const started = Date.now();
      try {
        const result = await actual.generate(args);
        captured.push({
          tool: args.tool,
          text: result.text,
          finishReason: result.finishReason,
          outputTokens: result.usage.outputTokens,
          ms: Date.now() - started,
        });
        return result;
      } catch (error) {
        captured.push({
          tool: args.tool,
          error: error instanceof Error ? error.message.slice(0, 500) : String(error),
          ms: Date.now() - started,
        });
        throw error;
      }
    },
  };
});

import { draftFromWire, draftToQuestions, PaperDraftWire } from "@/lib/exam-paper/draft";
import { gradePaperItem } from "@/lib/exam-paper/solve";
import { KATEX_OPTIONS, parseRichText } from "@/lib/rich-text";
import { parseModelJson, type QuizQuestionT } from "@/lib/schemas";
import { generateExamPaper } from "@/lib/services/exam-paper";
import { compactForQuiz } from "@/lib/services/quiz";
import { detectSubject, type SubjectArea } from "@/lib/subject-detector";
import { EXAM_PAPER_SOURCES } from "./fixtures/exam-paper-sources";

/** KRW per USD, the assumption used in docs/research/2026-12-13-pricing. */
const KRW_PER_USD = 1450;
const OUT_DIR = ".tmp/exam-paper-eval";

interface EvalSource {
  key: string;
  title: string;
  subject: SubjectArea;
  text: string;
  ocrLike: boolean;
}

interface RunRow {
  source: string;
  subject: SubjectArea;
  effort: string;
  ok: boolean;
  error?: string;
  requested: number;
  kept: number;
  groups: number;
  dropped: number;
  dropReasons: Record<string, number>;
  serverChecked: number;
  resolveChecked: number;
  resolveDisagreed: number;
  resolveTechnicalFailure: boolean;
  formats: Record<string, number>;
  withSteps: number;
  withTrap: number;
  withMath: number;
  withCode: number;
  withTable: number;
  withFigure: number;
  mathSegments: number;
  mathFailures: string[];
  keyMismatches: string[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  costKrw: number;
  krwPer10: number;
  seconds: number;
}

function envList(name: string): string[] {
  return (process.env[name] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

async function loadRealMaterials(ids: string[]): Promise<EvalSource[]> {
  if (!ids.length) return [];
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("real materials need NEXT_PUBLIC_SUPABASE_URL and the key");
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await sb
    .from("materials")
    .select("id, title, full_text, mime_type")
    .in("id", ids);
  if (error) throw new Error(`material load failed: ${error.message}`);
  return (data ?? [])
    .filter((m) => typeof m.full_text === "string" && m.full_text.trim().length > 200)
    .map((m) => {
      const text = m.full_text as string;
      return {
        key: `real-${String(m.id).slice(0, 8)}`,
        title: String(m.title ?? "자료"),
        subject: detectSubject({ materialTitle: String(m.title ?? "") }),
        text: compactForQuiz(text, 120_000),
        ocrLike:
          String(m.mime_type ?? "").startsWith("image/") ||
          /^=== Page \d+ ===$/m.test(text) ||
          text.includes("[unreadable]"),
      };
    });
}

/** Every text a student sees on the paper, for the math render check. */
function visibleTexts(q: QuizQuestionT): string[] {
  const paper = q.paper;
  const texts = [q.explanation ?? "", q.trapAnalysis ?? ""];
  if (paper) {
    texts.push(paper.prompt, paper.group.intro ?? "", ...(paper.options ?? []));
    texts.push(...(paper.steps ?? []));
    if (paper.group.table)
      texts.push(...paper.group.table.header, ...paper.group.table.rows.flat());
  } else {
    texts.push(q.stem);
  }
  return texts.filter(Boolean);
}

function mathCheck(q: QuizQuestionT): { segments: number; failures: string[] } {
  let segments = 0;
  const failures: string[] = [];
  for (const text of visibleTexts(q)) {
    for (const segment of parseRichText(text)) {
      if (segment.kind !== "math") continue;
      segments++;
      try {
        katex.renderToString(segment.tex, { ...KATEX_OPTIONS, displayMode: segment.display });
      } catch (error) {
        const reason = error instanceof Error ? error.message.split("\n")[0].slice(0, 80) : "?";
        failures.push(`${q.id}: ${segment.tex.slice(0, 60)} (${reason})`);
      }
    }
  }
  return { segments, failures };
}

/** On a failed run, rebuild the drop list from the raw draft so the cause is visible. */
function diagnoseRaw(text: string | undefined, requested: number) {
  if (!text) return { parse: "no reply" };
  try {
    const draft = draftFromWire(parseModelJson(PaperDraftWire, text));
    if (draft.rejected) return { parse: "rejected", reason: draft.reason };
    const flat = draftToQuestions(draft, {});
    return {
      parse: "ok",
      requested,
      draftGroups: draft.groups?.length ?? 0,
      draftItems: (draft.groups ?? []).reduce((n, g) => n + (g.items?.length ?? 0), 0),
      survivedServerChecks: flat.questions.length,
      dropped: flat.dropped,
    };
  } catch (error) {
    return {
      parse: "failed",
      error: error instanceof Error ? error.message.slice(0, 300) : String(error),
      head: text.slice(0, 400),
    };
  }
}

function tally(values: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of values) out[v] = (out[v] ?? 0) + 1;
  return out;
}

describe.runIf(shouldRun)("exam paper quality — real models, several subjects", () => {
  it("records quality, cost and latency per subject", async () => {
    mkdirSync(OUT_DIR, { recursive: true });
    const only = new Set(envList("EXAM_PAPER_EVAL_ONLY"));
    const efforts = (
      envList("EXAM_PAPER_EVAL_EFFORTS").length ? envList("EXAM_PAPER_EVAL_EFFORTS") : ["low"]
    ) as Array<"low" | "medium" | "high">;
    const requested = Number(process.env.EXAM_PAPER_EVAL_COUNT ?? 10);

    const sources: EvalSource[] = [
      ...EXAM_PAPER_SOURCES.filter((s) => !only.size || only.has(s.key)).map((s) => ({
        ...s,
        ocrLike: false,
      })),
      ...(await loadRealMaterials(envList("EXAM_PAPER_EVAL_MATERIAL_IDS"))),
    ];
    expect(sources.length).toBeGreaterThan(0);

    const rows: RunRow[] = [];
    for (const source of sources) {
      for (const effort of efforts) {
        captured.length = 0;
        const started = Date.now();
        const result = await generateExamPaper({
          materialText: source.text,
          title: source.title,
          difficulty: "보통",
          requestedCount: requested,
          subject: source.subject,
          allowOcrFuzzyEvidence: source.ocrLike,
          effort,
        });
        const seconds = (Date.now() - started) / 1000;
        // The reply actually parsed is the last one with a body (after a schema-refusal retry).
        const quizReply = [...captured].reverse().find((c) => c.tool === "quiz" && c.text);
        const row: RunRow = {
          source: source.key,
          subject: source.subject,
          effort,
          ok: result.ok,
          requested,
          kept: 0,
          groups: 0,
          dropped: 0,
          dropReasons: {},
          serverChecked: 0,
          resolveChecked: 0,
          resolveDisagreed: 0,
          resolveTechnicalFailure: false,
          formats: {},
          withSteps: 0,
          withTrap: 0,
          withMath: 0,
          withCode: 0,
          withTable: 0,
          withFigure: 0,
          mathSegments: 0,
          mathFailures: [],
          keyMismatches: [],
          inputTokens: 0,
          outputTokens: 0,
          costUsd: 0,
          costKrw: 0,
          krwPer10: 0,
          seconds,
        };

        if (!result.ok) {
          row.error = `${result.status} ${result.error}`;
          row.costUsd = result.costUsd;
          row.inputTokens = result.generation?.usage.inputTokens ?? 0;
          row.outputTokens = result.generation?.usage.outputTokens ?? 0;
          row.dropped = result.dropped?.length ?? 0;
          row.dropReasons = tally((result.dropped ?? []).map((d) => d.reason));
          writeFileSync(
            `${OUT_DIR}/${source.key}-${effort}.json`,
            `${JSON.stringify(
              {
                row,
                diagnosis: diagnoseRaw(quizReply?.text, requested),
                captured: captured.map((c) => ({ ...c, text: c.text?.slice(0, 20_000) })),
              },
              null,
              2,
            )}\n`,
          );
        } else {
          const qs = result.questions;
          row.kept = qs.length;
          row.groups = new Set(qs.map((q) => q.paper?.group.no)).size;
          row.dropped = result.dropped.length;
          row.dropReasons = tally(result.dropped.map((d) => d.reason));
          row.serverChecked = result.serverChecked;
          row.resolveChecked = result.resolve.checked;
          row.resolveDisagreed = result.resolve.disagreed;
          row.resolveTechnicalFailure = result.resolve.technicalFailure;
          row.formats = tally(qs.map((q) => q.paper?.format ?? "classic"));
          row.withSteps = qs.filter((q) => (q.paper?.steps?.length ?? 0) >= 2).length;
          row.withTrap = qs.filter((q) => (q.trapAnalysis ?? "").trim().length >= 10).length;
          row.withCode = qs.filter((q) => q.paper?.group.code).length;
          row.withTable = qs.filter((q) => q.paper?.group.table).length;
          row.withFigure = qs.filter((q) => q.paper?.figure ?? q.paper?.group.figure).length;
          for (const q of qs) {
            const math = mathCheck(q);
            row.mathSegments += math.segments;
            row.mathFailures.push(...math.failures);
            if (math.segments) row.withMath++;
            if (q.paper && q.paper.format !== "text") {
              const graded = gradePaperItem(q.paper, q.answer, q.answer);
              if (!graded.correct) row.keyMismatches.push(`${q.id}: ${q.answer}`);
            }
          }
          row.inputTokens = result.generation.usage.inputTokens + result.resolve.usage.inputTokens;
          row.outputTokens =
            result.generation.usage.outputTokens + result.resolve.usage.outputTokens;
          row.costUsd = result.costUsd;
          writeFileSync(
            `${OUT_DIR}/${source.key}-${effort}.json`,
            `${JSON.stringify(
              {
                row,
                title: result.title,
                dropped: result.dropped,
                questions: qs,
                rawDraft: quizReply?.text?.slice(0, 40_000),
              },
              null,
              2,
            )}\n`,
          );
        }
        row.costKrw = Math.round(row.costUsd * KRW_PER_USD * 10) / 10;
        row.krwPer10 = row.kept ? Math.round((row.costKrw / row.kept) * 100) / 10 : 0;
        rows.push(row);
        writeFileSync(`${OUT_DIR}/summary.json`, `${JSON.stringify(rows, null, 2)}\n`);
        console.info(
          `${source.key}/${effort}: ${row.ok ? "ok" : `FAIL ${row.error}`} kept ${row.kept}/${requested}` +
            ` groups ${row.groups} server ${row.serverChecked} resolve ${row.resolveDisagreed}/${row.resolveChecked}` +
            ` steps ${row.withSteps} trap ${row.withTrap} math ${row.mathSegments}(${row.mathFailures.length} bad)` +
            ` keyBad ${row.keyMismatches.length} ${row.costKrw}원 (10문항당 ${row.krwPer10}원) ${seconds.toFixed(1)}s`,
        );
      }
    }

    const okRows = rows.filter((r) => r.ok);
    const sum = (f: (r: RunRow) => number) => okRows.reduce((n, r) => n + f(r), 0);
    const kept = sum((r) => r.kept);
    const overall = {
      runs: rows.length,
      okRuns: okRows.length,
      keptRate: Math.round(
        (kept /
          Math.max(
            1,
            // Failed runs count their requested blanks too.
            rows.reduce((n, r) => n + r.requested, 0),
          )) *
          100,
      ),
      stepsRate: Math.round((sum((r) => r.withSteps) / Math.max(1, kept)) * 100),
      trapRate: Math.round((sum((r) => r.withTrap) / Math.max(1, kept)) * 100),
      mathFailures: sum((r) => r.mathFailures.length),
      keyMismatches: sum((r) => r.keyMismatches.length),
      resolveDisagreeRate: Math.round(
        (sum((r) => r.resolveDisagreed) /
          Math.max(
            1,
            sum((r) => r.resolveChecked),
          )) *
          100,
      ),
      avgKrwPer10: Math.round((sum((r) => r.krwPer10) / Math.max(1, okRows.length)) * 10) / 10,
      avgSeconds: Math.round(sum((r) => r.seconds) / Math.max(1, okRows.length)),
    };
    writeFileSync(`${OUT_DIR}/summary.json`, `${JSON.stringify({ overall, rows }, null, 2)}\n`);
    console.info("overall", overall);
  });
});
