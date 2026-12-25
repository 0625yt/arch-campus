/**
 * Tools that run as a row in `jobs`. The database refuses any other value (jobs_tool_check), so
 * a new tool needs a migration that adds it there too; job-tools.test.ts checks this.
 */
export const JOB_TOOLS = [
  "summarize",
  "quiz",
  "presentation",
  "report-structure",
  "book-review",
  "wizard-assignment",
  "wizard-cram",
  "syllabus-extract",
  "timetable-extract",
] as const;

export type EnqueueTool = (typeof JOB_TOOLS)[number];
