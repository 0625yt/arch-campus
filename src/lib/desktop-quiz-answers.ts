/**
 * The desktop app's "문제 만들기" prompt (desktop/src/prompts.cjs) writes every question first and
 * then a "정답과 해설" heading with the answers. Split there so the page can keep the answers
 * folded until the student has tried the questions. Returns null when no such heading exists
 * (short-material notice, refusal, or a model that ignored the format): show the text as is.
 */
export function splitDesktopQuizAnswers(
  text: string,
): { questions: string; answers: string } | null {
  // A line that is only the heading, optionally numbered ("2.") or followed by a colon.
  const heading = /^[ \t]*(?:\d+[.)][ \t]*)?정답\s*(?:과|및)\s*해설[ \t]*:?[ \t]*$/m.exec(text);
  if (!heading) return null;
  const questions = text.slice(0, heading.index).trim();
  const answers = text.slice(heading.index + heading[0].length).trim();
  if (!questions || !answers) return null;
  return { questions, answers };
}
