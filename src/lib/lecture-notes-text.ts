import { formatClock, type LectureAnnouncement, type LectureNotes } from "@/lib/lecture-recording";

/** Notes as plain text for the student's own notebook. */
export function lectureNotesText(title: string, notes: LectureNotes): string {
  const group = (heading: string, lines: string[]) =>
    lines.length ? `\n${heading}\n${lines.join("\n")}` : "";
  return [
    title,
    group("오늘 배운 것", notes.summary),
    group(
      "교수님이 강조한 곳",
      notes.emphasis.map((item) => `[${formatClock(item.at)}] ${item.point}`),
    ),
    group(
      "수업 흐름",
      notes.sections.map((s) => `[${formatClock(s.start)}] ${s.title}\n${s.summary}`),
    ),
    group(
      "핵심 개념",
      notes.keyConcepts.map((c) => `${c.term}: ${c.explanation}`),
    ),
    "\nAI가 받아쓰기를 바탕으로 정리한 글이에요. 시각을 보고 원래 수업으로 확인해 주세요.",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * One calendar entry id per notice. It comes from the kind and the day, because organizing the
 * class again may quote another sentence or list the notices in another order.
 */
export function announcementEventIds(
  lectureId: string,
  items: Pick<LectureAnnouncement, "kind" | "date" | "quote">[],
): string[] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const quote = item.quote.replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
    const said = `${item.kind}:${item.date || quote}`;
    const repeat = seen.get(said) ?? 0;
    seen.set(said, repeat + 1);
    return `${lectureId.slice(0, 24)}${hash48(`${said}:${repeat}`)}`;
  });
}

/** Two FNV-1a passes from different seeds, cut to the 12 hex digits a UUID ends with. */
function hash48(text: string): string {
  const pass = (seed: number) => {
    let hash = seed;
    for (const byte of new TextEncoder().encode(text)) hash = Math.imul(hash ^ byte, 0x01000193);
    return (hash >>> 0).toString(16).padStart(8, "0");
  };
  return `${pass(0x811c9dc5)}${pass(0x1b873593)}`.slice(0, 12);
}
