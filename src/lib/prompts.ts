import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PROMPT_QUALITY_RULES } from "@/lib/prompt-quality-rules";

const PROMPT_DIR = join(process.cwd(), "src/prompts");
const SHARED_DIR = join(PROMPT_DIR, "_shared");

const cache = new Map<string, string>();

function read(path: string): string {
  const cached = cache.get(path);
  if (cached !== undefined) return cached;
  const text = readFileSync(path, "utf8");
  cache.set(path, text);
  return text;
}

export type PromptName =
  | "summarize"
  | "summary-verify"
  | "quiz"
  | "exam-paper"
  | "quiz-resolve"
  | "quiz-verify"
  | "quiz-grade"
  | "presentation"
  | "syllabus"
  | "timetable"
  | "exam-cram"
  | "report-checklist"
  | "report-structure"
  | "assignment-submission"
  | "assignment-review"
  | "assignment-brief"
  | "assignment-chat"
  | "event-parse"
  | "exam-extract"
  | "exam-solve"
  | "chat"
  | "chat-free"
  | "book-review"
  | "book-review-paraphrase";

export function loadPrompt(name: PromptName): string {
  const persona = read(join(SHARED_DIR, "persona-schema.md"));
  const master = read(join(SHARED_DIR, "master-rules.md"));
  const tool = read(join(PROMPT_DIR, `${name}.md`));
  return [persona, master, tool, `## 도구별 최종 품질 점검\n${PROMPT_QUALITY_RULES[name]}`].join(
    "\n\n---\n\n",
  );
}

export function loadStandalonePrompt(
  name: "exam-instructions" | "lecture-transcribe" | "lecture-notes" | "academic-calendar",
): string {
  return read(join(PROMPT_DIR, `${name}.md`));
}
