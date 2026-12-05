import { z } from "zod";

export const MAX_SUBMISSION_CHARS = 36_000;
export const SubmissionCriteria = z.array(z.string().trim().min(2).max(420)).min(1).max(22);
export const SubmissionSections = z
  .array(
    z.object({
      id: z.number().int().positive().max(100),
      heading: z.string().max(160),
    }),
  )
  .max(20);

export const SubmissionFindings = z.object({
  checks: z
    .array(
      z.object({
        criterion: z.number().int().min(1).max(22),
        status: z.enum(["met", "missing", "uncertain"]),
        quote: z.string().trim().max(320),
        next: z.string().trim().min(3).max(320),
        section: z.number().int().min(0).max(100).optional(),
      }),
    )
    .max(22),
});

export function reconcileSubmissionFindings(
  criteria: string[],
  draft: string,
  output: z.infer<typeof SubmissionFindings>,
  sections: z.infer<typeof SubmissionSections> = [],
) {
  const normalize = (text: string) => text.normalize("NFC").replace(/\s+/gu, " ").trim();
  const source = normalize(draft);
  const pages = [...draft.matchAll(/^=== Page (\d+) ===[ \t]*\r?\n/gm)];
  const sectionMarkers = sections.length ? [...draft.matchAll(/^=== Section (\d+) ===$/gm)] : [];
  const sectionTexts = sections.map((section) => {
    const index = sectionMarkers.findIndex((marker) => Number(marker[1]) === section.id);
    if (index < 0) return { ...section, text: "" };
    const marker = sectionMarkers[index];
    return {
      ...section,
      text: normalize(
        draft.slice(marker.index + marker[0].length, sectionMarkers[index + 1]?.index),
      ),
    };
  });
  return criteria.map((requirement, index) => {
    const matches = output.checks.filter((item) => item.criterion === index + 1);
    const found = matches.length === 1 ? matches[0] : undefined;
    const quote = found?.quote ? normalize(found.quote) : "";
    const verified = quote.length >= 8 && source.includes(quote);
    const manual =
      /(?:글꼴|글씨\s*크기|폰트|줄\s*간격|여백|제출\s*(?:형식|기한|마감|경로|파일명)|쪽수|페이지\s*수|장\s*이내)/u.test(
        requirement,
      );
    const status =
      manual || !found || (found.status === "met" && !verified) ? "uncertain" : found.status;
    const page =
      verified &&
      pages.find((marker, pageIndex) => {
        const from = marker.index + marker[0].length;
        const to = pages[pageIndex + 1]?.index ?? draft.length;
        return normalize(draft.slice(from, to)).includes(quote);
      });
    const matchesInDraft = verified ? sectionTexts.filter(({ text }) => text.includes(quote)) : [];
    const section =
      !manual &&
      (matchesInDraft.length === 1
        ? matchesInDraft[0]
        : (matchesInDraft.length ? matchesInDraft : sectionTexts).find(
            (item) =>
              item.text && item.id === found?.section && (!verified || matchesInDraft.length),
          ));
    return {
      requirement,
      status,
      quote: verified ? quote : "",
      page: page ? Number(page[1]) : null,
      ...(section ? { section: section.id } : {}),
      next: manual
        ? "제출 파일과 LMS 안내에서 이 조건을 직접 확인해 주세요."
        : (found?.next ?? "과제 안내와 문서를 직접 대조해 주세요."),
    };
  });
}

export type SubmissionCheck = ReturnType<typeof reconcileSubmissionFindings>[number];
