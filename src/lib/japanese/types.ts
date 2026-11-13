export type Word = readonly [japanese: string, reading: string, korean: string];
export type Line = readonly [japanese: string, korean: string];

export interface JapaneseLesson {
  title: string;
  goal: string;
  scene: string;
  speakers: readonly [string, string];
  words: readonly [Word, Word, Word, Word];
  phrase: readonly [japanese: string, korean: string, usage: string];
  grammar: readonly [
    pattern: string,
    explanation: string,
    japanese: string,
    korean: string,
    contrast: string,
  ];
  dialogue: readonly [Line, Line, Line, Line, ...Line[]];
  challenge: readonly [
    prompt: string,
    answer: string,
    distractor1: string,
    distractor2: string,
    feedback: string,
  ];
  mission: readonly [task: string, sample: string, korean: string];
}

export function lesson(
  title: string,
  goal: string,
  scene: string,
  speakers: JapaneseLesson["speakers"],
  words: JapaneseLesson["words"],
  phrase: JapaneseLesson["phrase"],
  grammar: JapaneseLesson["grammar"],
  dialogue: JapaneseLesson["dialogue"],
  challenge: JapaneseLesson["challenge"],
  mission: JapaneseLesson["mission"],
): JapaneseLesson {
  return { title, goal, scene, speakers, words, phrase, grammar, dialogue, challenge, mission };
}
