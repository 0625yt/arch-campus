export const WIZARD_MATERIAL_LIMIT = 8;
export const WIZARD_RUBRIC_LIMIT = 2000;
export const WIZARD_NOTES_LIMIT = 2000;
/**
 * CLAUDE.md §4 guard 1: the warning on every AI body draft (book review, presentation,
 * report, assignment drafts). Shown bold at the head and tail of results, and written into
 * copies and Word/PPTX exports. Plagiarism checkers match similarity and AI detectors are
 * probabilistic, so the warning says "may be flagged" rather than promising detection
 * (2026-12-10 user decision). The wording still needs legal review.
 */
export const AI_DRAFT_NOTICE = {
  lead: "AI 초안입니다.",
  warning:
    "본인 표현으로 다시 쓰지 않으면 AI 탐지·표절 검사에서 의심받을 수 있고, 학교 규정상 부정행위가 될 수 있습니다.",
  responsibility: "AI 사용 여부는 학교 규정대로 밝히세요. 제출 책임은 본인.",
} as const;

export const WIZARD_DRAFT_NOTICE = `⚠️ ${AI_DRAFT_NOTICE.lead} ${AI_DRAFT_NOTICE.warning} ${AI_DRAFT_NOTICE.responsibility}`;
/** The same warning with the `**bold**` markers of CLAUDE.md §4, for plain-text files. */
export const MARKED_DRAFT_NOTICE = `⚠️ ${AI_DRAFT_NOTICE.lead} **${AI_DRAFT_NOTICE.warning}** ${AI_DRAFT_NOTICE.responsibility}`;
