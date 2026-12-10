export const WIZARD_MATERIAL_LIMIT = 8;
export const WIZARD_RUBRIC_LIMIT = 2000;
export const WIZARD_NOTES_LIMIT = 2000;
/**
 * CLAUDE.md §4 guard 1: the warning on every AI body draft (book review, presentation,
 * report, assignment drafts). Shown bold at the head and tail of results, and written into
 * copies and Word/PPTX exports. The wording still needs legal review.
 */
export const AI_DRAFT_NOTICE = {
  lead: "AI 초안입니다.",
  warning: "본인 표현으로 다시 쓰지 않으면 학교 표절 검사기에 잡힙니다.",
  responsibility: "제출 책임은 본인.",
} as const;

export const WIZARD_DRAFT_NOTICE = `⚠️ ${AI_DRAFT_NOTICE.lead} ${AI_DRAFT_NOTICE.warning} ${AI_DRAFT_NOTICE.responsibility}`;
/** The same warning with the `**bold**` markers of CLAUDE.md §4, for plain-text files. */
export const MARKED_DRAFT_NOTICE = `⚠️ ${AI_DRAFT_NOTICE.lead} **${AI_DRAFT_NOTICE.warning}** ${AI_DRAFT_NOTICE.responsibility}`;
