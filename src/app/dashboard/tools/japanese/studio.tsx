"use client";

import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CircleHelp,
  Headphones,
  Languages,
  LibraryBig,
  Map as MapIcon,
  MessageCircle,
  RotateCcw,
  Volume2,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { type ReviewRating, ratingLabel } from "@/lib/fsrs";
import {
  chapters,
  lessonChecks,
  lessons,
  type StudyCard,
  type WeeklyLesson,
} from "@/lib/japanese/curriculum";
import { foundationReadings } from "@/lib/japanese/foundation-readings";
import { kanaRows, soundNotes } from "@/lib/japanese/kana";
import {
  dueCards,
  emptyProgress,
  finishLesson,
  type JapaneseProgress,
  rateCard,
  readProgress,
  resumeWeek,
} from "@/lib/japanese/progress";
import { type Speak, useJapaneseAudio } from "./audio";
import s from "./studio.module.css";
import { Wordbook } from "./wordbook";

const views = [
  { id: "lesson", label: "레슨", Icon: BookOpen },
  { id: "kana", label: "문자 연습", Icon: Languages },
  { id: "words", label: "어휘집", Icon: LibraryBig },
  { id: "roadmap", label: "52주 지도", Icon: MapIcon },
  { id: "review", label: "복습", Icon: RotateCcw },
] as const;

type View = (typeof views)[number]["id"];

export function JapaneseStudio({ storageKey }: { storageKey: string }) {
  const [progress, setProgress] = useState(emptyProgress);
  const [ready, setReady] = useState(false);
  const [persistent, setPersistent] = useState(true);
  const [view, setView] = useState<View>("lesson");
  const [week, setWeek] = useState<number | null>(null);
  const [clock, setClock] = useState(0);
  const panel = useRef<HTMLElement>(null);
  const { speak, stop, message } = useJapaneseAudio();

  useEffect(() => {
    function load() {
      try {
        setProgress(readProgress(localStorage.getItem(storageKey)));
      } catch {
        setPersistent(false);
      }
      setReady(true);
    }
    load();
    const sync = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) load();
    };
    const tick = () => setClock(Date.now());
    tick();
    const interval = window.setInterval(tick, 30_000);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.clearInterval(interval);
    };
  }, [storageKey]);

  const activeWeek = week ?? resumeWeek(progress);
  const active = lessons[activeWeek - 1];
  const due = ready ? dueCards(progress, clock) : [];

  function save(value: JapaneseProgress) {
    setProgress(value);
    setClock(Date.now());
    try {
      localStorage.setItem(storageKey, JSON.stringify(value));
      setPersistent(true);
    } catch {
      setPersistent(false);
    }
  }

  function open(nextView: View) {
    stop();
    setView(nextView);
  }

  function selectWeek(next: number) {
    stop();
    setWeek(next);
    setView("lesson");
    save({ ...progress, lastWeek: next });
    requestAnimationFrame(() => panel.current?.focus());
  }

  return (
    <div className={s.studio}>
      <Link href="/dashboard/tools" className={s.back}>
        <ArrowLeft size={16} aria-hidden="true" /> 학업 도구
      </Link>
      <header className={s.hero}>
        <div className={s.heroType}>
          <p className={s.eyebrow}>
            ARCH CAMPUS <span aria-hidden="true">/</span> LANGUAGE STUDIO
          </p>
          <h1>일본어 스튜디오</h1>
          <p>
            첫인사부터 일본어 발표까지. 캠퍼스에서 만나는 한 장면씩, 52주 동안 말할 수 있는 범위를
            넓혀요.
          </p>
          <div className={s.heroMeta}>
            <span>완전 초보부터</span>
            <span>주 5회 · 하루 25–35분 권장</span>
          </div>
        </div>
        <div className={s.heroGraphic} aria-hidden="true">
          <span className={s.sun} />
          <span lang="ja" className={s.glyph}>
            話
          </span>
          <span className={s.ticket}>
            キャンパス<span>01 — 52</span>
          </span>
        </div>
      </header>

      <div className={s.status}>
        <div>
          <p>
            나의 여정{" "}
            <strong>
              {progress.completed.length} / {lessons.length}주 완료
            </strong>
          </p>
          <progress
            aria-label="완료한 주차"
            max={lessons.length}
            value={progress.completed.length}
          />
        </div>
        <span>
          {persistent
            ? "진도는 이 브라우저에 저장돼요."
            : "이 브라우저에서는 진도를 저장할 수 없어요."}
        </span>
      </div>

      <nav className={s.nav} aria-label="일본어 학습 메뉴">
        {views.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            className={s.navButton}
            onClick={() => open(id)}
          >
            <Icon size={17} aria-hidden="true" /> {label}
            {id === "review" && due.length > 0 ? ` ${due.length}` : ""}
          </button>
        ))}
      </nav>
      <p className={s.audioNotice} role="status">
        {message}
      </p>

      <section ref={panel} tabIndex={-1} aria-label="일본어 학습 내용" className={s.panel}>
        {!ready ? <p role="status">이어서 공부할 위치를 찾는 중이에요.</p> : null}
        {ready && view === "lesson" && (
          <div className={s.lessonLayout}>
            <aside className={s.sidebar}>
              <p className={s.eyebrow}>CHAPTER {active.chapter + 1} / 4</p>
              <h2>{chapters[active.chapter].title}</h2>
              <p>{chapters[active.chapter].goal}</p>
              <label className={s.weekSelect}>
                공부할 주차
                <select
                  value={activeWeek}
                  onChange={(event) => selectWeek(Number(event.target.value))}
                >
                  {chapters.map((chapter, index) => (
                    <optgroup key={chapter.title} label={chapter.title}>
                      {lessons
                        .filter((item) => item.chapter === index)
                        .map((item) => (
                          <option key={item.week} value={item.week}>
                            {item.week}주 · {item.title}
                            {progress.completed.includes(item.week) ? " (완료)" : ""}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <p className={s.small}>
                학습 순서: 장면 듣기 → 단어·표현 → 문법 → 내 말로 연습 → 복습.
              </p>
              {activeWeek <= 4 && (
                <button type="button" className={s.secondary} onClick={() => open("kana")}>
                  가나부터 연습하기 <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
            </aside>
            <Lesson
              key={activeWeek}
              lesson={active}
              speak={speak}
              stop={stop}
              complete={progress.completed.includes(activeWeek)}
              onComplete={() => {
                setWeek(activeWeek);
                save(finishLesson(progress, activeWeek));
              }}
              onNext={
                activeWeek < lessons.length
                  ? () => selectWeek(activeWeek + 1)
                  : () => open("review")
              }
            />
          </div>
        )}
        {ready && view === "kana" && <Kana speak={speak} />}
        {ready && view === "words" && <Wordbook speak={speak} selectWeek={selectWeek} />}
        {ready && view === "roadmap" && (
          <Roadmap completed={progress.completed} selected={activeWeek} selectWeek={selectWeek} />
        )}
        {ready && view === "review" && (
          <Review
            cards={due}
            speak={speak}
            onRate={(id, rating) => save(rateCard(progress, id, rating, new Date()))}
            onReturn={() => open("lesson")}
          />
        )}
      </section>
    </div>
  );
}

function AudioButton({
  text,
  speak,
  label = "일본어 듣기",
}: {
  text: string;
  speak: Speak;
  label?: string;
}) {
  return (
    <button type="button" className={s.audio} aria-label={label} onClick={() => speak([text])}>
      <Volume2 size={17} aria-hidden="true" />
    </button>
  );
}

function Lesson({
  lesson,
  speak,
  stop,
  complete,
  onComplete,
  onNext,
}: {
  lesson: WeeklyLesson;
  speak: Speak;
  stop: () => void;
  complete: boolean;
  onComplete: () => void;
  onNext: () => void;
}) {
  const [translations, setTranslations] = useState(true);
  const [readings, setReadings] = useState(true);
  const [roleplay, setRoleplay] = useState(false);
  const [visible, setVisible] = useState<number[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [mission, setMission] = useState(false);
  const checks = lessonChecks(lesson);
  const readingLines: readonly string[] | undefined = foundationReadings[lesson.week - 1];
  const linesToSpeak = lesson.dialogue
    .filter((_, index) => !roleplay || index % 2 === 0)
    .map(([ja]) => ja);
  const count = checks.filter((check) => answers[check.id] === check.answer).length;
  const [phrase, phraseKo, usage] = lesson.phrase;
  const [pattern, explanation, example, exampleKo, contrast] = lesson.grammar;

  return (
    <article className={s.lesson}>
      <header className={s.lessonHeading}>
        <p className={s.eyebrow}>
          WEEK {String(lesson.week).padStart(2, "0")} · {chapters[lesson.chapter].label}
          {complete ? " · 완료" : ""}
        </p>
        <h2>{lesson.title}</h2>
        <p>{lesson.goal}</p>
      </header>

      <section className={s.card} aria-labelledby="jp-dialogue">
        <div className={s.sectionHead}>
          <div>
            <p className={s.eyebrow}>01 / SCENE</p>
            <h3 id="jp-dialogue">예제 대화</h3>
          </div>
          <MessageCircle size={22} aria-hidden="true" />
        </div>
        <p className={s.scene}>{lesson.scene}</p>
        <div className={s.actions}>
          <button type="button" className={s.secondary} onClick={() => speak(linesToSpeak)}>
            <Headphones size={16} aria-hidden="true" /> {roleplay ? "상대 대사 듣기" : "전체 듣기"}
          </button>
          <button type="button" className={s.secondary} onClick={() => speak(linesToSpeak, true)}>
            느리게 듣기
          </button>
          <button type="button" className={s.secondary} onClick={stop}>
            정지
          </button>
          <button
            type="button"
            className={s.secondary}
            aria-pressed={!translations}
            onClick={() => setTranslations((value) => !value)}
          >
            한국어 가리기
          </button>
          {readingLines && (
            <button
              type="button"
              className={s.secondary}
              aria-pressed={!readings}
              onClick={() => setReadings(!readings)}
            >
              읽는 법 가리기
            </button>
          )}
          <button
            type="button"
            className={s.secondary}
            aria-pressed={roleplay}
            onClick={() => {
              stop();
              setRoleplay((value) => !value);
              setVisible([]);
            }}
          >
            역할 연습
          </button>
        </div>
        {roleplay && (
          <p className={s.small}>
            ‘{lesson.speakers[1]}’ 역할을 맡아 소리 내어 답한 뒤 모범 대사를 확인해요.
          </p>
        )}
        <ol className={s.dialogue}>
          {lesson.dialogue.map(([ja, ko], index) => {
            const hidden = roleplay && index % 2 === 1 && !visible.includes(index);
            return (
              <li key={ja} className={s.turn} data-reply={index % 2 === 1}>
                <p className={s.speaker}>{lesson.speakers[index % 2]}</p>
                {hidden ? (
                  <button
                    className={s.secondary}
                    type="button"
                    onClick={() => setVisible([...visible, index])}
                  >
                    내 차례 · 모범 대사 보기
                  </button>
                ) : (
                  <div className={s.line}>
                    <div>
                      <p lang="ja">{ja}</p>
                      {readings &&
                        readingLines &&
                        readingLines[index].replaceAll(" ", "") !== ja && (
                          <p lang="ja" className={s.reading}>
                            {readingLines[index]}
                          </p>
                        )}
                      {translations && <p className={s.translation}>{ko}</p>}
                    </div>
                    <AudioButton text={ja} speak={speak} label={`${index + 1}번째 대사 듣기`} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <section className={s.card} aria-labelledby="jp-words">
        <div className={s.sectionHead}>
          <div>
            <p className={s.eyebrow}>02 / VOCABULARY</p>
            <h3 id="jp-words">단어와 장면 표현</h3>
          </div>
        </div>
        <ul className={s.words}>
          {lesson.words.map(([ja, reading, ko]) => (
            <li key={ja}>
              <div>
                <strong lang="ja">{ja}</strong>
                <p className={s.reading} lang="ja">
                  {reading}
                </p>
                <p>{ko}</p>
              </div>
              <AudioButton text={reading} speak={speak} label={`${ja} 듣기`} />
            </li>
          ))}
        </ul>
        <div className={s.featureLine}>
          <div>
            <p className={s.eyebrow}>그대로 꺼내 쓰는 표현</p>
            <p lang="ja">{phrase}</p>
            <p>{phraseKo}</p>
            <p className={s.small}>{usage}</p>
          </div>
          <AudioButton text={phrase} speak={speak} />
        </div>
      </section>

      <section className={s.card} aria-labelledby="jp-grammar">
        <div className={s.sectionHead}>
          <div>
            <p className={s.eyebrow}>03 / PATTERN</p>
            <h3 id="jp-grammar">문법으로 문장 만들기</h3>
          </div>
        </div>
        <p className={s.pattern}>{pattern}</p>
        <p>{explanation}</p>
        <div className={s.featureLine}>
          <div>
            <p lang="ja">{example}</p>
            <p>{exampleKo}</p>
          </div>
          <AudioButton text={example} speak={speak} />
        </div>
        <p className={s.note}>
          <strong>헷갈리기 쉬운 점</strong> {contrast}
        </p>
      </section>

      <section className={s.card} aria-labelledby="jp-check">
        <div className={s.sectionHead}>
          <div>
            <p className={s.eyebrow}>04 / RECALL</p>
            <h3 id="jp-check">보지 않고 떠올리기</h3>
          </div>
          <span aria-live="polite">
            {count} / {checks.length}
          </span>
        </div>
        {checks.map((check, index) => {
          const selected = answers[check.id];
          const correct = selected === check.answer;
          return (
            <fieldset className={s.check} key={check.id}>
              <legend>
                <span>
                  {index + 1}. {check.label}
                </span>{" "}
                {check.prompt}
              </legend>
              {check.choices.map((choice) => (
                <button
                  type="button"
                  key={choice}
                  lang={check.language}
                  aria-pressed={selected === choice}
                  data-result={selected === choice ? (correct ? "correct" : "wrong") : undefined}
                  className={s.choice}
                  onClick={() => setAnswers({ ...answers, [check.id]: choice })}
                >
                  {choice}
                </button>
              ))}
              {selected && (
                <p className={s.feedback} role="status">
                  {correct
                    ? `정답이에요. ${check.feedback}`
                    : "아직 맞지 않아요. 위 예문이나 대화를 다시 확인하고 골라 보세요."}
                </p>
              )}
            </fieldset>
          );
        })}
      </section>

      <section className={s.card} aria-labelledby="jp-mission">
        <div className={s.sectionHead}>
          <div>
            <p className={s.eyebrow}>05 / YOUR TURN</p>
            <h3 id="jp-mission">내 말로 해 보기</h3>
          </div>
          <CircleHelp size={21} aria-hidden="true" />
        </div>
        <p>{lesson.mission[0]}</p>
        <details className={s.details}>
          <summary>말해 본 뒤 모범 문장 확인</summary>
          <div className={s.featureLine}>
            <div>
              <p lang="ja">{lesson.mission[1]}</p>
              <p>{lesson.mission[2]}</p>
            </div>
            <AudioButton text={lesson.mission[1]} speak={speak} />
          </div>
        </details>
        {!complete && (
          <label className={s.confirm}>
            <input
              type="checkbox"
              checked={mission}
              onChange={(event) => setMission(event.target.checked)}
            />{" "}
            내 상황에 맞게 말해 보거나 써 봤어요.
          </label>
        )}
        <div className={s.finish}>
          {complete ? (
            <>
              <span>
                <Check size={17} aria-hidden="true" /> 이 주차 학습 완료
              </span>
              <button type="button" className={s.primary} onClick={onNext}>
                {lesson.week < lessons.length ? "다음 주차" : "복습 시작"}
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              <p className={s.small}>
                확인 문제 3개를 맞히고 미션을 연습하면 이번 주를 완료할 수 있어요.
              </p>
              <button
                type="button"
                className={s.primary}
                disabled={count !== checks.length || !mission}
                onClick={onComplete}
              >
                이번 주 완료 <Check size={17} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </section>
    </article>
  );
}

function Kana({ speak }: { speak: Speak }) {
  const [script, setScript] = useState<"hiragana" | "katakana">("hiragana");
  const [reading, setReading] = useState(true);
  return (
    <section className={s.card} aria-labelledby="jp-kana">
      <p className={s.eyebrow}>START HERE / 46 × 2</p>
      <h2 id="jp-kana">문자부터 읽기</h2>
      <p>
        히라가나는 조사와 어미 등에, 가타카나는 외래어와 이름 등에 자주 써요. 하루에 한두 줄씩 읽고,
        로마자 힌트를 끈 상태로 다시 소리 내 보세요.
      </p>
      <div className={s.actions}>
        <button
          type="button"
          className={s.secondary}
          aria-pressed={script === "hiragana"}
          onClick={() => setScript("hiragana")}
        >
          히라가나
        </button>
        <button
          type="button"
          className={s.secondary}
          aria-pressed={script === "katakana"}
          onClick={() => setScript("katakana")}
        >
          가타카나
        </button>
        <button
          type="button"
          className={s.secondary}
          aria-pressed={!reading}
          onClick={() => setReading(!reading)}
        >
          로마자 힌트 가리기
        </button>
      </div>
      <div className={s.kanaGrid}>
        {kanaRows.map((row) => (
          <div className={s.kanaRow} key={row[0].sound}>
            {row.map((item) => (
              <button
                type="button"
                className={s.kanaKey}
                key={item.sound}
                aria-label={`${item[script]} 듣기`}
                onClick={() => speak([item[script]])}
              >
                <span lang="ja">{item[script]}</span>
                {reading && <small>{item.sound}</small>}
              </button>
            ))}
          </div>
        ))}
      </div>
      <KanaRecall key={script} script={script} />
      <h3 className={s.subhead}>글자표 다음에 볼 소리 규칙</h3>
      <ul className={s.soundNotes}>
        {soundNotes.map(([title, note, ja]) => (
          <li key={title}>
            <div>
              <strong>{title}</strong>
              <p>{note}</p>
              <p lang="ja">{ja}</p>
            </div>
            <AudioButton text={ja} speak={speak} label={`${title} 예시 듣기`} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function KanaRecall({ script }: { script: "hiragana" | "katakana" }) {
  const all = kanaRows.flat();
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState("");
  const item = all[(index * 17) % all.length];
  const other = [all[(index * 17 + 3) % all.length], all[(index * 17 + 7) % all.length]];
  const choices =
    index % 3 === 0
      ? [item, ...other]
      : index % 3 === 1
        ? [other[0], item, other[1]]
        : [...other, item];
  return (
    <fieldset className={s.check}>
      <legend>
        <span>
          문자 확인 · {(index % all.length) + 1} / {all.length}
        </span>{" "}
        소리 ‘{item.sound}’에 해당하는 글자는?
      </legend>
      <div className={s.actions}>
        {choices.map((choice) => (
          <button
            type="button"
            key={choice.sound}
            lang="ja"
            className={s.secondary}
            aria-pressed={selected === choice.sound}
            onClick={() => setSelected(choice.sound)}
          >
            {choice[script]}
          </button>
        ))}
      </div>
      {selected && (
        <p role="status" className={s.feedback}>
          {selected === item.sound
            ? "정답이에요."
            : "다시 골라 보세요. 글자표에서 소리를 확인해도 좋아요."}
        </p>
      )}
      <button
        type="button"
        className={s.primary}
        disabled={selected !== item.sound}
        onClick={() => {
          setSelected("");
          setIndex((index + 1) % all.length);
        }}
      >
        다음 문자 <ArrowRight size={16} aria-hidden="true" />
      </button>
    </fieldset>
  );
}

function Roadmap({
  completed,
  selected,
  selectWeek,
}: {
  completed: number[];
  selected: number;
  selectWeek: (week: number) => void;
}) {
  return (
    <div className={s.roadmap}>
      <section className={s.card}>
        <p className={s.eyebrow}>YOUR YEAR IN JAPANESE</p>
        <h2>52주 학습 지도</h2>
        <p>
          1일 차에는 장면을 듣고, 2일 차에는 단어와 표현을 떠올려요. 3일 차에는 문장을 바꿔 만들고,
          4일 차에는 역할을 맡아 말하고, 5일 차에는 확인 문제와 복습을 마쳐요.
        </p>
        <p className={s.small}>
          목표는 일상 대화에 익숙해지고 익숙한 주제에 이유를 붙여 설명하는 능력이에요. 이 과정은
          자격시험이나 유창성을 보장하지 않아요. 실제 대화 상대와 말하는 시간을 함께 확보해 보세요.
        </p>
      </section>
      {chapters.map((chapter, index) => (
        <details
          className={s.chapter}
          key={chapter.title}
          open={lessons[selected - 1].chapter === index}
        >
          <summary>
            <span>
              <small>WEEK {chapter.range}</small>
              <strong>{chapter.title}</strong>
            </span>
            <span>
              {completed.filter((week) => lessons[week - 1].chapter === index).length} / 13
            </span>
          </summary>
          <p>{chapter.goal}</p>
          <ol>
            {lessons
              .filter((lesson) => lesson.chapter === index)
              .map((lesson) => (
                <li key={lesson.week}>
                  <button type="button" onClick={() => selectWeek(lesson.week)}>
                    <span>{lesson.week}주</span>
                    <strong>{lesson.title}</strong>
                    {completed.includes(lesson.week) ? (
                      <Check size={17} aria-label="완료" />
                    ) : (
                      <ArrowRight size={17} aria-hidden="true" />
                    )}
                  </button>
                </li>
              ))}
          </ol>
        </details>
      ))}
    </div>
  );
}

function Review({
  cards,
  speak,
  onRate,
  onReturn,
}: {
  cards: StudyCard[];
  speak: Speak;
  onRate: (id: string, rating: ReviewRating) => void;
  onReturn: () => void;
}) {
  const current = cards[0];
  return (
    <section className={s.card} aria-labelledby="jp-review">
      <p className={s.eyebrow}>SPACED PRACTICE</p>
      <h2 id="jp-review">오늘의 복습 · {cards.length}개</h2>
      {current ? (
        <ReviewCard
          key={current.id}
          card={current}
          speak={speak}
          onRate={(rating) => onRate(current.id, rating)}
        />
      ) : (
        <>
          <p>지금 복습할 카드가 없어요. 레슨을 마치면 단어·표현·문법·대화 카드가 여기 모여요.</p>
          <button type="button" className={s.primary} onClick={onReturn}>
            레슨으로 돌아가기 <ArrowRight size={17} aria-hidden="true" />
          </button>
        </>
      )}
    </section>
  );
}

function ReviewCard({
  card,
  speak,
  onRate,
}: {
  card: StudyCard;
  speak: Speak;
  onRate: (rating: ReviewRating) => void;
}) {
  const [revealed, setRevealed] = useState(false);
  return (
    <div className={s.reviewCard}>
      <p className={s.eyebrow}>
        {card.week}주 · {card.category}
      </p>
      <h3>{card.cue}</h3>
      <p className={s.small}>답을 보기 전에 일본어로 말해 보세요.</p>
      {revealed ? (
        <>
          <div className={s.featureLine}>
            <div>
              <p lang="ja">{card.answer[0]}</p>
              {card.reading && (
                <p lang="ja" className={s.reading}>
                  {card.reading}
                </p>
              )}
              {card.note && <p className={s.small}>{card.note}</p>}
            </div>
            <AudioButton text={card.reading ?? card.answer[0]} speak={speak} />
          </div>
          <p className={s.small}>기억하기 어려웠다면 더 빨리 다시 보여 드려요.</p>
          <div className={s.actions}>
            {([1, 2, 3, 4] as const).map((rating) => (
              <button
                type="button"
                key={rating}
                className={s.secondary}
                onClick={() => onRate(rating)}
              >
                {ratingLabel(rating)}
              </button>
            ))}
          </div>
        </>
      ) : (
        <button type="button" className={s.primary} onClick={() => setRevealed(true)}>
          정답 보기
        </button>
      )}
    </div>
  );
}
