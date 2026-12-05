"use client";

import { FileText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import styles from "./home.module.css";

const STEPS = [
  {
    title: "강의계획서를 올리면",
    body: "PDF든 사진이든 그대로 올려요. 날짜와 시험 범위를 먼저 읽어 둡니다.",
  },
  {
    title: "날짜는 일정이 되고",
    body: "시험·과제·발표 날짜를 캘린더 후보로 보여 줘요. 확인한 것만 저장돼요.",
  },
  {
    title: "본문은 요약이 되고",
    body: "강의자료를 핵심만 정리하고, 문장마다 원문 페이지를 붙여 둡니다.",
  },
  {
    title: "요약은 문제가 됩니다",
    body: "내 자료로 연습 문제를 만들고, 틀린 문제는 근거와 함께 다시 보여 줘요.",
  },
] as const;

/**
 * 랜딩의 단 하나의 큰 장면. 스크롤하는 동안 화면이 고정되고, 강의계획서 한 장이
 * 일정 → 요약 → 문제로 바뀐다. 단계 제목은 버튼이라 키보드로도 이동할 수 있다.
 */
export function SemesterStory() {
  const sectionRef = useRef<HTMLElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = section.getBoundingClientRect();
      const travel = rect.height - window.innerHeight;
      const p = travel > 0 ? Math.min(1, Math.max(0, -rect.top / travel)) : 0;
      progressRef.current?.style.setProperty("--p", p.toFixed(3));
      // 고정 무대가 상단바 아래에 있는 동안 상단바를 어두운 유리로 바꾼다.
      section.toggleAttribute("data-under-nav", rect.top <= 52 && rect.bottom > 52);
      setStep(Math.min(STEPS.length - 1, Math.floor(p * STEPS.length)));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  function goTo(index: number) {
    const section = sectionRef.current;
    if (!section) return;
    const travel = section.offsetHeight - window.innerHeight;
    const top = section.getBoundingClientRect().top + window.scrollY;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({
      top: top + travel * ((index + 0.5) / STEPS.length),
      behavior: reduce ? "auto" : "smooth",
    });
  }

  return (
    <section id="story" ref={sectionRef} className={styles.story} aria-labelledby="story-title">
      <div className={styles.storySticky}>
        <div>
          <h2 id="story-title" className={styles.storyIntro}>
            자료 한 장이
            <br />
            학기 전체가 됩니다
          </h2>
          <ol className={styles.storySteps}>
            {STEPS.map((item, index) => (
              <li key={item.title}>
                <button
                  type="button"
                  className={styles.storyStep}
                  aria-current={index === step ? "step" : undefined}
                  onClick={() => goTo(index)}
                >
                  <span className={styles.storyStepNo}>{index + 1}</span>
                  <span className={styles.storyStepTitle}>{item.title}</span>
                  <span className={styles.storyStepBody}>{item.body}</span>
                </button>
              </li>
            ))}
          </ol>
          <div ref={progressRef} className={styles.storyProgress} aria-hidden>
            <span />
          </div>
          {/* 좁은 화면에서는 단계 버튼이 번호만 보이므로 현재 단계 설명을 따로 보여 준다. */}
          <div className={styles.storyNow} aria-hidden>
            <p className={styles.storyStepTitle}>{STEPS[step].title}</p>
            <p className={styles.storyNowBody}>{STEPS[step].body}</p>
          </div>
        </div>

        <div className={styles.stage} data-step={step} data-illustration aria-hidden>
          <div className={styles.sheet}>
            <div className={styles.scan} />
            <p className={styles.sheetFile}>
              <FileText size={13} />
              자료구조_강의계획서.pdf
            </p>
            <p className={styles.sheetTitle}>자료구조 강의계획서</p>
            <span className={styles.sheetRow} style={{ width: "92%" }} />
            <span className={styles.sheetRow} style={{ width: "74%" }} />
            <p className={styles.sheetDate}>
              <b>10월 21일</b> 중간고사
            </p>
            <span className={styles.sheetRow} style={{ width: "86%" }} />
            <p className={styles.sheetDate}>
              <b>11월 4일</b> 과제 3 마감
            </p>
            <span className={styles.sheetRow} style={{ width: "64%" }} />
            <span className={styles.sheetRow} style={{ width: "80%" }} />
            <p className={styles.sheetDate}>
              <b>12월 16일</b> 기말고사
            </p>
          </div>

          <div className={styles.cal}>
            <p className={styles.calHead}>
              다가오는 일정 <span>자료구조</span>
            </p>
            <div className={styles.calEvent} data-urgent>
              <i />
              <span>
                <strong>중간고사</strong>
                <small>10월 21일 10:00</small>
              </span>
              <em>D-4</em>
            </div>
            <div className={styles.calEvent}>
              <i />
              <span>
                <strong>과제 3 마감</strong>
                <small>11월 4일 23:59</small>
              </span>
              <em>D-18</em>
            </div>
            <div className={styles.calEvent}>
              <i />
              <span>
                <strong>기말고사</strong>
                <small>12월 16일 10:00</small>
              </span>
              <em>D-60</em>
            </div>
          </div>

          <div className={styles.summary}>
            <p className={styles.summaryTitle}>3주차 스택과 큐</p>
            <p className={styles.summaryItem}>
              스택은 나중에 넣은 데이터가 먼저 나오는 구조예요.
              <span className={styles.pageTag}>p.3</span>
            </p>
            <p className={styles.summaryItem}>
              큐는 먼저 넣은 데이터가 먼저 나와요. 줄 서기를 떠올리면 쉬워요.
              <span className={styles.pageTag}>p.4</span>
            </p>
            <p className={styles.summaryItem}>
              원형 큐는 배열 앞쪽 빈 칸을 다시 써서 공간을 아껴요.
              <span className={styles.pageTag}>p.6</span>
            </p>
          </div>

          <div className={styles.quiz}>
            <p className={styles.quizQ}>스택에 A, B, C 순서로 넣었다면 가장 먼저 꺼내지는 것은?</p>
            <p className={styles.quizChoice}>A</p>
            <p className={styles.quizChoice}>B</p>
            <p className={styles.quizChoice} data-state="right">
              C <small>맞았어요</small>
            </p>
            <p className={styles.quizWhy}>
              <b>근거 p.3</b> 나중에 넣은 데이터가 먼저 나와요
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
