import { describe, expect, it } from "vitest";
import { chapters, lessonChecks, lessons, studyCards } from "./curriculum";
import { foundationReadings } from "./foundation-readings";
import { kanaRows } from "./kana";
import {
  dueCards,
  emptyProgress,
  finishLesson,
  rateCard,
  readProgress,
  resumeWeek,
} from "./progress";
import { searchWordbook, wordbook } from "./wordbook";

describe("일본어 과정", () => {
  it("52주 모든 레슨을 열고 단어·표현·문법·대화·확인 문제·미션을 제공한다", () => {
    expect(chapters.map((chapter) => chapter.lessons.length)).toEqual([13, 13, 13, 13]);
    expect(lessons.map((lesson) => lesson.week)).toEqual(
      Array.from({ length: 52 }, (_, index) => index + 1),
    );
    expect(new Set(lessons.map((lesson) => lesson.title)).size).toBe(52);
    for (const lesson of lessons) {
      expect(new Set(lesson.words.map(([ja]) => ja)).size).toBe(4);
      expect(lesson.words.every((word) => word.every((entry) => entry.trim().length > 0))).toBe(
        true,
      );
      expect(lesson.phrase[2].length).toBeGreaterThan(10);
      expect(lesson.grammar[1].length).toBeGreaterThan(10);
      expect(lesson.grammar[4].length).toBeGreaterThan(10);
      expect(lesson.dialogue.length).toBeGreaterThanOrEqual(4);
      expect(new Set(lesson.dialogue.map(([ja]) => ja)).size).toBe(lesson.dialogue.length);
      expect(lesson.mission.every((entry) => entry.trim().length > 0)).toBe(true);
      const checks = lessonChecks(lesson);
      expect(checks).toHaveLength(3);
      for (const check of checks) {
        expect(new Set(check.choices).size).toBe(3);
        expect(check.choices.filter((choice) => choice === check.answer)).toHaveLength(1);
      }
    }
  });

  it("입문 대사별 읽는 법과 가나 기본 글자 전체를 갖춘다", () => {
    expect(foundationReadings).toHaveLength(13);
    for (const [index, readings] of foundationReadings.entries()) {
      expect(readings).toHaveLength(lessons[index].dialogue.length);
      expect(readings.every((line) => !/\p{Script=Han}/u.test(line))).toBe(true);
    }
    const kana = kanaRows.flat();
    expect(new Set(kana.map((entry) => entry.hiragana)).size).toBe(46);
    expect(new Set(kana.map((entry) => entry.katakana)).size).toBe(46);
  });
});

describe("어휘집", () => {
  it("일본어 표기·히라가나·전각 또는 반각 가타카나·한국어로 같은 항목을 찾는다", () => {
    expect(wordbook).toHaveLength(260);
    for (const query of ["コーヒー", "こーひー", "ｺｰﾋｰ", "커피"]) {
      expect(searchWordbook(query, "all", "단어").map((entry) => entry.japanese)).toContain(
        "コーヒー",
      );
    }
    expect(searchWordbook("도서관", 0, "단어").map((entry) => entry.week)).toEqual([6]);
    expect(searchWordbook("", 3, "표현")).toHaveLength(13);
    expect(searchWordbook("일치하지 않는 검색어", "all", "all")).toEqual([]);
  });
});

describe("진도와 간격 복습", () => {
  it("완료는 중복 계산하지 않고 건너뛴 미완료 주차도 이어간다", () => {
    const progress = finishLesson(finishLesson(emptyProgress, 52), 52);
    expect(progress.completed).toEqual([52]);
    expect(resumeWeek(progress)).toBe(1);
    expect(resumeWeek(finishLesson(emptyProgress, 1))).toBe(2);
    expect(resumeWeek({ ...progress, lastWeek: 30 })).toBe(30);
  });

  it("학습한 레슨만 복습하고 평가 후 저장·복원과 다음 복습 시점을 지킨다", () => {
    const now = new Date("2026-11-13T04:00:00.000Z");
    expect(dueCards(emptyProgress, +now)).toEqual([]);
    expect(new Set(studyCards.map((card) => card.id)).size).toBe(364);
    const completed = finishLesson(emptyProgress, 1);
    const due = dueCards(completed, +now);
    expect(due).toHaveLength(7);
    expect(due.every((item) => item.week === 1)).toBe(true);
    const next = rateCard(completed, due[0].id, 3, now);
    const restored = readProgress(JSON.stringify(next));
    expect(restored).toEqual(next);
    expect(dueCards(restored, +now)).toHaveLength(6);
    const nextTime = Date.parse(restored.reviews[due[0].id].dueAt);
    expect(nextTime).toBeGreaterThan(+now);
    expect(dueCards(restored, nextTime)[0].id).toBe(due[0].id);
  });

  it("잘못된 브라우저 저장값을 읽어도 첫 레슨을 열 수 있다", () => {
    expect(readProgress("not json")).toEqual(emptyProgress);
    expect(readProgress('{"version":1,"lastWeek":53,"completed":[],"reviews":{}}')).toEqual(
      emptyProgress,
    );
  });
});
