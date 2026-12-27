"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import clay from "@/components/clay.module.css";
import styles from "./landing.module.css";
import { Shot } from "./shot";

const SCREENS = [
  {
    name: "home",
    title: "홈",
    body: "하루 일정이 아치 하나예요. 돌을 누르면 장소와 남은 시간이 보여요.",
    alt: "수업 두 개와 팀플, 알바, 과제 마감이 돌 다섯 개로 쌓인 홈 화면",
  },
  {
    name: "calendar",
    title: "일정",
    body: "시간표 사진과 강의계획서를 넣으면 한 학기가 캘린더에 들어가요.",
    alt: "시험과 약속이 색으로 표시된 월간 일정 화면",
  },
  {
    name: "study",
    title: "공부",
    body: "과목마다 아치 하나. 넣기, 요약, 문제, 복습을 마칠 때마다 돌이 차요.",
    alt: "자료구조 아치에 돌 세 개가 놓인 공부 화면",
  },
  {
    name: "summary",
    title: "요약",
    body: "문장마다 원문 쪽수가 붙어 있어서, 누르면 그 쪽이 열려요.",
    alt: "강의자료 요약과 문제 만들기 버튼이 있는 자료 화면",
  },
  {
    name: "review",
    title: "복습",
    body: "잊을 때쯤 다시 볼 문제가 과목별 돌로 쌓여요.",
    alt: "과목 세 개의 돌이 쌓여 있고 오늘 복습 9문제라고 적힌 복습 화면",
  },
  {
    name: "tools",
    title: "도구",
    body: "과제 공지를 넣으면 마감, 분량, 감점 조건을 표로 정리해요.",
    alt: "과제 공지 정리와 여러 과제 도구가 있는 도구 화면",
  },
] as const;

/** The real app on phones, side by side. Swipe, the two buttons and arrow keys all move the row. */
export function Screens() {
  const railRef = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const update = () => {
      const max = rail.scrollWidth - rail.clientWidth - 4;
      setEdge({ start: rail.scrollLeft <= 4, end: rail.scrollLeft >= max });
    };
    update();
    rail.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      rail.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  function move(direction: 1 | -1) {
    const rail = railRef.current;
    const first = rail?.children[0] as HTMLElement | undefined;
    const second = rail?.children[1] as HTMLElement | undefined;
    if (!rail || !first || !second) return;
    const step = second.offsetLeft - first.offsetLeft;
    const seen = Math.max(1, Math.floor(rail.clientWidth / step) - 1);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rail.scrollBy({ left: direction * step * seen, behavior: reduce ? "auto" : "smooth" });
  }

  return (
    <section id="highlights" className={styles.screens} aria-labelledby="highlights-title">
      <div className={styles.screensHead}>
        <h2 id="highlights-title" className={styles.headline}>
          지금 쓰는 화면 그대로
        </h2>
        <div className={styles.railNav}>
          <button
            type="button"
            className={clay.white}
            onClick={() => move(-1)}
            disabled={edge.start}
            aria-label="이전 화면"
          >
            <ChevronLeft size={20} aria-hidden />
          </button>
          <button
            type="button"
            className={clay.white}
            onClick={() => move(1)}
            disabled={edge.end}
            aria-label="다음 화면"
          >
            <ChevronRight size={20} aria-hidden />
          </button>
        </div>
      </div>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: 가로 스크롤 목록을 키보드 화살표로 넘길 수 있게 포커스를 받는다 */}
      <ul ref={railRef} className={styles.rail} tabIndex={0} aria-label="arch 실제 화면 모음">
        {SCREENS.map((screen) => (
          <li key={screen.name}>
            <div className={styles.phone}>
              <Shot
                name={screen.name}
                alt={screen.alt}
                sizes="(max-width: 639px) 70vw, (max-width: 1023px) 280px, 270px"
              />
            </div>
            <h3>{screen.title}</h3>
            <p>{screen.body}</p>
          </li>
        ))}
      </ul>
      <figure className={styles.wide}>
        <div>
          <Shot
            name="home"
            wide
            alt="컴퓨터로 연 홈 화면. 왼쪽에 오늘 하루의 큰 아치, 오른쪽에 한 주의 작은 아치 일곱 개가 있다."
            sizes="(max-width: 1120px) 100vw, 1080px"
          />
        </div>
        <figcaption>컴퓨터에서는 오늘과 한 주가 나란히 보여요</figcaption>
      </figure>
    </section>
  );
}
