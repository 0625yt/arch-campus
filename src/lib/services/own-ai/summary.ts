import "server-only";
import { z } from "zod";
import { MAX_STYLES_PER_REQUEST, STYLE_ORDER } from "@/lib/material-policy";
import type { OwnAiRun, OwnAiSummaryDone } from "@/lib/own-ai-protocol";
import { loadPrompt } from "@/lib/prompts";
import { SummarizeGenerationSchema, SummarizeOutput, type SummarizeOutputT } from "@/lib/schemas";
import { logServerError } from "@/lib/server-log";
import {
  buildSummaryContext,
  mergePartialSummaries,
  parseSummarizeWithCap,
  summaryRegionNote,
  withCoverage,
} from "@/lib/services/summarize";
import { detectSubject } from "@/lib/subject-detector";
import { splitSummarySource } from "@/lib/summary-chunks";
import { groundSummaryCitations, SummaryCitationError } from "@/lib/summary-grounding";
import { SUMMARY_SCOPES } from "@/lib/summary-scope";
import {
  SUMMARY_SOURCE_REFERENCE_RULE,
  summarySourceSegments,
} from "@/lib/summary-source-segments";
import { getAdminSupabase } from "@/lib/supabase/admin";
import {
  composePrompt,
  fail,
  OwnAiBase,
  type OwnAiOutcome,
  ownAiModelId,
  shortHash,
} from "./shared";

/** Larger than the server's regions: every run costs the student a wait, not us a bill. */
const REGION_CHARS = 24_000;
const REGION_PAGES = 8;
const MAX_REGIONS = 64;
/** The desktop app runs prompts one by one, so a longer list only grows the response. */
const RUNS_PER_STEP = 8;

export const OwnAiSummaryBody = OwnAiBase.extend({
  materialId: z.uuid(),
  styles: z.array(z.enum(STYLE_ORDER)).max(MAX_STYLES_PER_REQUEST).default([]),
  intentNote: z.string().trim().max(120).default(""),
  summaryScope: z.enum(SUMMARY_SCOPES).default("full"),
});

function readRegion(raw: string, region: string): SummarizeOutputT {
  const parsed = parseSummarizeWithCap(raw);
  return groundSummaryCitations(
    { ...parsed, blocks: summarySourceSegments(region).resolve(parsed.blocks) },
    region,
  );
}

function repairNote(error: unknown): string {
  return error instanceof SummaryCitationError
    ? "직전 응답의 인용을 확인하지 못했습니다. sourceQuote에는 내용을 뒷받침하는 source 구간 id를 정확히 선택하세요. 원문에 없는 설명이나 새로운 id를 만들지 마세요."
    : "직전 응답의 JSON 형식이 잘못됐습니다. leadSentence, blocks, keywords, reviewSpots, watermark를 가진 단일 JSON 객체를 끝까지 작성하세요. 표 대신 bullets나 para를 사용하고 반복을 줄이세요.";
}

export async function stepOwnAiSummary(
  ownerId: string,
  body: z.infer<typeof OwnAiSummaryBody>,
): Promise<OwnAiOutcome<OwnAiSummaryDone>> {
  const db = getAdminSupabase();
  const { data: material, error } = await db
    .from("materials")
    .select("id, title, type, full_text, page_count")
    .eq("id", body.materialId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) return fail(503, "자료를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");
  if (!material || material.type === "exam") return fail(404, "자료를 찾을 수 없어요.");
  const source = material.full_text ?? "";
  if (source.trim().length < 60)
    return fail(422, "자료 본문이 비어 있거나 너무 짧아 요약을 만들 수 없어요.");

  const active = await db
    .from("jobs")
    .select("id")
    .eq("owner_id", ownerId)
    .eq("material_id", material.id)
    .eq("tool", "summarize")
    .in("status", ["pending", "running"])
    .limit(1);
  if (active.error) return fail(503, "진행 중인 작업을 확인하지 못했어요.");
  if (active.data.length)
    return fail(409, "이 자료의 요약을 이미 만들고 있어요. 끝난 뒤 다시 시도해 주세요.");

  const regions = splitSummarySource(source, REGION_CHARS, REGION_PAGES);
  if (regions.length > MAX_REGIONS)
    return fail(422, "자료가 너무 길어요. 단원별로 나눠 올려 주세요.");

  const rules = `${loadPrompt("summarize")}\n${SUMMARY_SOURCE_REFERENCE_RULE}`;
  const context = buildSummaryContext({
    title: material.title,
    type: material.type,
    pageCount: material.page_count ?? undefined,
    classification: null,
    styles: body.styles,
    subject: detectSubject({ classificationDomain: null, materialTitle: material.title }),
    intentNote: body.intentNote,
    summaryScope: body.summaryScope,
    originalLength: source.length,
  });
  const partials: SummarizeOutputT[] = [];
  const runs: OwnAiRun[] = [];
  // The request is part of the id: an answer written for other options must not be reused.
  const requestKey = JSON.stringify([body.styles, body.intentNote, body.summaryScope]);
  for (const [index, region] of regions.entries()) {
    const id = `s${index}-${shortHash(`${requestKey}\n${region}`)}`;
    const makeRun = (runId: string, note: string): OwnAiRun => ({
      id: runId,
      tier: "standard",
      json: true,
      prompt: composePrompt({
        rules,
        context: `${regions.length > 1 ? summaryRegionNote(index, regions.length) : ""}${note}${context}`,
        data: JSON.stringify({ source: summarySourceSegments(region).segments }),
        schema: SummarizeGenerationSchema,
      }),
    });
    const first = body.outputs[id];
    if (first === undefined) {
      runs.push(makeRun(id, ""));
      continue;
    }
    try {
      partials.push(readRegion(first, region));
    } catch (firstError) {
      const repairId = `${id}-r`;
      const repaired = body.outputs[repairId];
      if (repaired === undefined) {
        runs.push(makeRun(repairId, `${repairNote(firstError)}\n`));
        continue;
      }
      try {
        partials.push(readRegion(repaired, region));
      } catch {
        return fail(
          422,
          "내 AI가 만든 요약의 형식이나 원문 인용을 확인하지 못했어요. 기존 요약은 그대로 두었어요. 다시 시도해 주세요.",
          true,
        );
      }
    }
  }
  if (runs.length)
    return {
      status: "pending",
      runs: runs.slice(0, RUNS_PER_STEP),
      done: partials.length,
      total: regions.length,
    };

  const checked = SummarizeOutput.safeParse(
    withCoverage(
      partials.length > 1 ? mergePartialSummaries(partials, regions) : partials[0],
      {
        ownerId,
        materialId: material.id,
        title: material.title,
        type: material.type,
        fullText: source,
        sanitizedText: source,
        pageCount: material.page_count,
        parserWarnings: [],
        summaryScope: body.summaryScope,
      },
      regions.length,
    ),
  );
  if (!checked.success)
    return fail(422, "요약 형식을 확인하지 못했어요. 다시 시도해 주세요.", true);
  const saved = await db
    .from("materials")
    .update({
      summary_payload: checked.data,
      summary_keywords: checked.data.keywords ?? null,
      summary_model_id: ownAiModelId(body.provider),
      last_summarized_at: new Date().toISOString(),
    })
    .eq("id", material.id)
    .eq("owner_id", ownerId)
    .select("id")
    .maybeSingle();
  if (saved.error || !saved.data) {
    logServerError("[own-ai.summary] save failed", saved.error);
    return fail(503, "요약을 저장하지 못했어요. 다시 시도해 주세요.");
  }
  return { status: "done", result: { ok: true, done: true } };
}
