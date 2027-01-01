"use client";

import { FileText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ClayStage } from "@/components/clay-stage/clay-stage";
import { towerView } from "@/components/clay-stage/scene";
import { stackBlocks } from "@/components/clay-stage/stack";
import type { ArchStage } from "@/lib/course-arch";
import styles from "./landing.module.css";

const STEPS = [
  {
    name: "넣기",
    title: "강의자료를 넣으면",
    body: "PDF든 사진이든 그대로 올려요. 강의계획서라면 시험과 과제 날짜가 일정 후보로 나와요.",
  },
  {
    name: "요약",
    title: "핵심이 요약되고",
    body: "강의자료를 핵심만 정리하고, 문장마다 원문 쪽수를 붙여 둬요.",
  },
  {
    name: "문제",
    title: "요약은 문제가 되고",
    body: "내 자료로 연습 문제를 만들고, 틀린 문제는 근거와 함께 보여 줘요.",
  },
  {
    name: "복습",
    title: "잊을 때쯤 다시 나와요",
    body: "틀렸거나 헷갈린 문제가 알맞은 날 복습으로 돌아와요.",
  },
] as const;

/**
 * The one big scene: while you scroll, the screen stays and a course's tower fills, one block
 * for each study step. The steps are buttons: a list beside the tower on a computer, the names on
 * the blocks on a phone.
 */
export function SemesterStory() {
  const sectionRef = useRef<HTMLElement>(null);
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

  const blocks = stackBlocks("story", "blue", (step + 1) as ArchStage).map((block, index) => ({
    ...block,
    h: 0.66,
    on: index === step,
  }));

  return (
    <section id="story" ref={sectionRef} className={styles.story} aria-labelledby="story-title">
      <div className={styles.storySticky}>
        <div className={styles.storyText}>
          <h2 id="story-title" className={styles.headline}>
            자료 한 장이
            <br />
            학기 전체가 됩니다
          </h2>
          <ol className={styles.storySteps}>
            {STEPS.map((item, index) => (
              <li key={item.name}>
                <button
                  type="button"
                  aria-current={index === step ? "step" : undefined}
                  onClick={() => goTo(index)}
                >
                  <span className={styles.stepName}>{item.name}</span>
                  <span className={styles.stepTitle}>{item.title}</span>
                  <span className={styles.stepBody}>{item.body}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>

        <div className={styles.stage}>
          <ClayStage
            className={styles.stageTower}
            scene={{ towers: [{ id: "story", blocks }], view: towerView(blocks, { sx: 0.4 }) }}
            labels={STEPS.map((item, index) => ({
              id: blocks[index].id,
              at: "side",
              on: index === step,
              name: `${item.name}, ${item.title}`,
              content: item.name,
            }))}
            onPick={(id) => goTo(blocks.findIndex((block) => block.id === id))}
            label="공부 단계"
          />
          <div className={styles.now}>
            <b>{STEPS[step].title}</b>
            <span>{STEPS[step].body}</span>
          </div>
          <div className={styles.panels} data-illustration aria-hidden>
            <div className={styles.panel} data-on={step === 0 || undefined}>
              <p className={styles.panelFile}>
                <FileText size={15} />
                자료구조_강의계획서.pdf
              </p>
              <p className={styles.panelRow}>
                중간고사 <b>10월 21일</b>
              </p>
              <p className={styles.panelRow}>
                과제 3 마감 <b>11월 4일</b>
              </p>
              <p className={styles.panelRow}>
                기말고사 <b>12월 16일</b>
              </p>
            </div>
            <div className={styles.panel} data-on={step === 1 || undefined}>
              <p className={styles.panelTitle}>3주차 스택과 큐</p>
              <p className={styles.panelRow}>
                스택은 나중에 넣은 것이 먼저 나와요 <b>3쪽</b>
              </p>
              <p className={styles.panelRow}>
                큐는 먼저 넣은 것이 먼저 나와요 <b>4쪽</b>
              </p>
              <p className={styles.panelRow}>
                원형 큐는 앞쪽 빈칸을 다시 써요 <b>6쪽</b>
              </p>
            </div>
            <div className={styles.panel} data-on={step === 2 || undefined}>
              <p className={styles.panelTitle}>A, B, C 순서로 넣은 스택에서 먼저 나오는 것은?</p>
              <p className={styles.choices}>
                <span>A</span>
                <span>B</span>
                <span data-right>C 맞았어요</span>
              </p>
              <p className={styles.panelWhy}>근거 3쪽, 나중에 넣은 것이 먼저 나와요</p>
            </div>
            <div className={styles.panel} data-on={step === 3 || undefined}>
              <p className={styles.panelTitle}>오늘 다시 볼 문제</p>
              <p className={styles.panelRow}>
                원형 큐가 가득 찬 때 <b>어제 틀림</b>
              </p>
              <p className={styles.panelRow}>
                스택과 큐의 차이 <b>3일 전</b>
              </p>
              <p className={styles.panelRow}>
                재귀가 쌓이는 곳 <b>일주일 전</b>
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
