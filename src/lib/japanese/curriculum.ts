import { campus } from "./campus";
import { dailyLife } from "./daily-life";
import { foundation } from "./foundation";
import { independent } from "./independent";
import type { JapaneseLesson, Line } from "./types";

export const chapters = [
  {
    title: "첫 문장",
    range: "01–13",
    label: "문자·입문",
    goal: "내 이름과 하루를 소개하고 친구와 약속을 잡아요.",
    lessons: foundation,
  },
  {
    title: "혼자서도 OK",
    range: "14–26",
    label: "일상·이동",
    goal: "부탁, 허락, 교통, 분실물 같은 일상 상황에 대응해요.",
    lessons: dailyLife,
  },
  {
    title: "캠퍼스 생활",
    range: "27–39",
    label: "수업·관계",
    goal: "조교에게 연락하고 팀 프로젝트를 일본어로 조율해요.",
    lessons: campus,
  },
  {
    title: "내 생각을 전하는 일본어",
    range: "40–52",
    label: "이유·의견·발표",
    goal: "기사의 핵심을 전하고, 내 제안과 근거를 설명해요.",
    lessons: independent,
  },
] as const;

export const lessons = chapters.flatMap(({ lessons }, chapter) =>
  (lessons as readonly JapaneseLesson[]).map((lesson, index) => ({
    ...lesson,
    week: chapter * 13 + index + 1,
    chapter,
  })),
);
export type WeeklyLesson = (typeof lessons)[number];

export interface Check {
  id: string;
  label: string;
  prompt: string;
  choices: readonly [string, string, string];
  answer: string;
  feedback: string;
  language: "ja" | "ko";
}

function check(
  id: string,
  label: string,
  prompt: string,
  answer: string,
  first: string,
  second: string,
  feedback: string,
  language: Check["language"],
  offset: number,
): Check {
  const choices: [string, string, string] =
    offset % 3 === 0
      ? [answer, first, second]
      : offset % 3 === 1
        ? [first, answer, second]
        : [first, second, answer];
  return { id, label, prompt, answer, choices, feedback, language };
}

export function lessonChecks(lesson: WeeklyLesson) {
  const [word, second, third, fourth] = lesson.words;
  const [prompt, answer, a, b, feedback] = lesson.challenge;
  const target = lesson.dialogue[lesson.week % 2 ? 1 : 2];
  const distractors = lesson.dialogue.filter((line) => line !== target);
  return [
    check(
      "word",
      "단어",
      `‘${word[2]}’에 해당하는 단어는?`,
      word[0],
      second[0],
      third[0],
      `${word[0]}(${word[1]})의 뜻은 ‘${word[2]}’이에요. ${fourth[0]}(${fourth[1]})도 함께 떠올려 보세요.`,
      "ja",
      lesson.week,
    ),
    check("pattern", "표현과 문법", prompt, answer, a, b, feedback, "ja", lesson.week + 1),
    check(
      "dialogue",
      "대화 이해",
      `대화 속 ‘${target[0]}’의 의미로 맞는 것은?`,
      target[1],
      distractors[0][1],
      distractors[1][1],
      `이 장면에서는 ‘${target[1]}’라는 뜻으로 쓰였어요.`,
      "ko",
      lesson.week + 2,
    ),
  ];
}

export interface StudyCard {
  id: string;
  week: number;
  category: "단어" | "표현" | "문법" | "대화";
  cue: string;
  answer: Line;
  reading?: string;
  note?: string;
}

export const studyCards: StudyCard[] = lessons.flatMap((lesson) => {
  const { week, words, phrase, grammar, dialogue } = lesson;
  return [
    ...words.map(
      ([ja, reading, ko], index): StudyCard => ({
        id: `${week}:word:${index}`,
        week,
        category: "단어",
        cue: ko,
        answer: [ja, ko],
        reading,
      }),
    ),
    {
      id: `${week}:phrase`,
      week,
      category: "표현",
      cue: phrase[1],
      answer: [phrase[0], phrase[1]],
      note: phrase[2],
    },
    {
      id: `${week}:grammar`,
      week,
      category: "문법",
      cue: grammar[3],
      answer: [grammar[2], grammar[3]],
      note: grammar[1],
    },
    {
      id: `${week}:dialogue`,
      week,
      category: "대화",
      cue: `${dialogue[0][1]} → ${dialogue[1][1]}`,
      answer: dialogue[1],
      note: dialogue[0][0],
    },
  ];
});
