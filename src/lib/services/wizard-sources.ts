import "server-only";
import { z } from "zod";
import { hasSupportedMeasurements, verifyAssignmentTable } from "@/lib/assignment-evidence";
import { assertDocumentContent } from "@/lib/parsers/content";
import { sanitizePromptField } from "@/lib/prompt-safety";
import { AssignmentTable, type WizardSourceReferenceT } from "@/lib/schemas";
import { createSourceLocator } from "@/lib/source-grounding";
import { splitSummarySource } from "@/lib/summary-chunks";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { WIZARD_MATERIAL_LIMIT } from "@/lib/wizard-limits";

export interface WizardMaterial {
  id: string;
  title: string;
  fullText: string;
}

export const WizardMaterialIds = z
  .array(z.string().uuid())
  .max(WIZARD_MATERIAL_LIMIT)
  .refine((ids) => new Set(ids).size === ids.length, "같은 자료를 두 번 연결할 수 없어요.");

export async function loadWizardMaterials(ownerId: string, ids: string[]) {
  const materials: WizardMaterial[] = [];
  if (!ids.length) return { ok: true, materials } as const;
  const { data, error } = await getAdminSupabase()
    .from("materials")
    .select("id, title, full_text")
    .eq("owner_id", ownerId)
    .in("id", ids);
  if (error) return { ok: false, status: 500, error: "자료를 불러오지 못했어요." } as const;
  const byId = new Map(data.map((item) => [item.id, item]));
  for (const id of ids) {
    const item = byId.get(id);
    if (!item) {
      return { ok: false, status: 404, error: "선택한 자료 중 열 수 없는 자료가 있어요." } as const;
    }
    const fullText = item.full_text ?? "";
    try {
      assertDocumentContent({ text: fullText, source: "txt" });
    } catch {
      return {
        ok: false,
        status: 422,
        error: `‘${item.title}’ 본문을 아직 읽을 수 없어요. 학습 자료에서 확인한 뒤 다시 선택해 주세요.`,
      } as const;
    }
    materials.push({ id, title: item.title, fullText });
  }
  return { ok: true, materials } as const;
}

const SOURCE_CHAR_BUDGET = 36_000;
const EXCERPT_CHARS = 1450;

export function prepareWizardSources(
  materials: WizardMaterial[],
  query: string,
  options?: { complete: boolean },
) {
  const terms = [
    ...new Set(
      query
        .normalize("NFKC")
        .toLowerCase()
        .match(/[\p{L}\p{N}]{2,}/gu),
    ),
  ]
    .sort((a, b) => b.length - a.length)
    .slice(0, 80);
  // Reserve a similar share for each selected source. Searching each document's
  // complete extracted text avoids using only covers and opening pages.
  const maxPerSource = Math.min(
    8000,
    Math.floor(SOURCE_CHAR_BUDGET / Math.max(1, materials.length)),
  );
  const excerpts = materials.flatMap((material, file) => {
    const fullText = material.fullText.trim();
    if (!fullText) return [];
    if (options?.complete || fullText.length <= maxPerSource) {
      return [{ id: `S${file + 1}-1`, text: fullText, material }];
    }
    const chunks = splitSummarySource(fullText, EXCERPT_CHARS, 1);
    const ranked = chunks.map((text, index) => {
      const normalized = text.normalize("NFKC").toLowerCase();
      return {
        text,
        index,
        score: terms.reduce(
          (sum, term) => sum + (normalized.includes(term) ? Math.min(term.length, 8) : 0),
          0,
        ),
      };
    });
    const picks = ranked.sort((a, b) => b.score - a.score || a.index - b.index);
    let remaining = maxPerSource;
    const selected: { text: string; index: number }[] = [];
    for (const item of picks) {
      if (item.text.length > remaining) continue;
      selected.push(item);
      remaining -= item.text.length;
    }
    return selected
      .sort((a, b) => a.index - b.index)
      .map(({ text, index }) => ({
        id: `S${file + 1}-${index + 1}`,
        text,
        material,
      }));
  });
  const byId = new Map(excerpts.map((excerpt) => [excerpt.id, excerpt]));
  const locators = new Map<string, ReturnType<typeof createSourceLocator>>();
  const prompt = excerpts
    .map(
      ({ id, material, text }) =>
        `[발췌 ${id} · ${sanitizePromptField(material.title, 120)}]\n${text}`,
    )
    .join("\n\n");

  function verify(references: WizardSourceReferenceT[] | undefined): WizardSourceReferenceT[] {
    const verified = new Map<string, WizardSourceReferenceT>();
    for (const { sourceId, quote } of references ?? []) {
      const excerpt = byId.get(sourceId);
      const compact = quote.replace(/\s+/g, "");
      if (!excerpt || compact.length < 10 || !excerpt.text.replace(/\s+/g, "").includes(compact))
        continue;
      const { material } = excerpt;
      let locate = locators.get(material.id);
      if (!locate) {
        locate = createSourceLocator(material.fullText);
        locators.set(material.id, locate);
      }
      const anchor = locate(quote);
      if (
        !anchor ||
        anchor.quote.replace(/\s+/g, "").replace(/[\p{P}\p{S}]+$/u, "") !==
          compact.replace(/[\p{P}\p{S}]+$/u, "")
      )
        continue;
      verified.set(`${sourceId}:${anchor.quote}`, {
        sourceId,
        materialId: material.id,
        title: material.title,
        page: anchor.page,
        quote: anchor.quote,
      });
    }
    return [...verified.values()];
  }

  function checkDraft<
    T extends { draft?: string; references?: WizardSourceReferenceT[]; table?: unknown },
  >(part: T, studentNotes: string | undefined) {
    part.references = verify(part.references);
    const parsed = AssignmentTable.safeParse(part.table);
    part.table = parsed.success ? verifyAssignmentTable(parsed.data, part.references) : undefined;

    if (part.draft) {
      // Tables use the separate, validated field. Never render an unverified
      // duplicate table embedded in generated prose.
      part.draft = part.draft
        .split("\n")
        .filter((line) => !/^\s*\|.*\|/u.test(line) && !/^\s*\[[^\]]{0,45}표\]\s*$/u.test(line))
        .join("\n")
        .trim();
    }
    const usedIds = [...(part.draft ?? "").matchAll(/\[(S\d+-\d+(?:\s*,\s*S\d+-\d+)*)\]/g)].flatMap(
      (match) => match[1].split(/\s*,\s*/),
    );
    if (
      !studentNotes?.trim() ||
      !usedIds.length ||
      usedIds.some((id) => !part.references?.some((reference) => reference.sourceId === id)) ||
      !hasSupportedMeasurements(part.draft ?? "", [
        studentNotes,
        ...part.references
          .filter(({ sourceId }) => usedIds.includes(sourceId))
          .map(({ quote }) => quote),
      ])
    )
      delete part.draft;
  }

  return { prompt, verify, checkDraft };
}
