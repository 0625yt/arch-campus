import { lessons } from "./curriculum";

export interface WordbookEntry {
  id: string;
  week: number;
  chapter: number;
  kind: "단어" | "표현";
  japanese: string;
  reading?: string;
  korean: string;
  note?: string;
}

export const wordbook: WordbookEntry[] = lessons.flatMap((lesson) => [
  ...lesson.words.map(
    ([japanese, reading, korean], index): WordbookEntry => ({
      id: `${lesson.week}:word:${index}`,
      week: lesson.week,
      chapter: lesson.chapter,
      kind: "단어",
      japanese,
      reading,
      korean,
    }),
  ),
  {
    id: `${lesson.week}:phrase`,
    week: lesson.week,
    chapter: lesson.chapter,
    kind: "표현",
    japanese: lesson.phrase[0],
    korean: lesson.phrase[1],
    note: lesson.phrase[2],
  },
]);

function normalized(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) - 0x60))
    .replace(/[\s\p{P}]/gu, "");
}

export function searchWordbook(
  query: string,
  chapter: number | "all",
  kind: WordbookEntry["kind"] | "all",
) {
  const search = normalized(query);
  return wordbook.filter(
    (entry) =>
      (chapter === "all" || entry.chapter === chapter) &&
      (kind === "all" || entry.kind === kind) &&
      (!search ||
        [entry.japanese, entry.korean, entry.reading ?? ""].some((text) =>
          normalized(text).includes(search),
        )),
  );
}
