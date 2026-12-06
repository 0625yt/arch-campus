"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import styles from "./home.module.css";

const TILES = [
  {
    title: "홈을 열면, 지금 할 일부터",
    body: "다음 수업, 오늘 흐름, 다가오는 마감이 시간에 맞춰 바뀌어요.",
    src: "/landing/app-home.jpg",
    width: 2880,
    height: 1800,
    alt: "내일 첫 수업, 오늘 흐름, 이번 주 시간표가 보이는 홈 화면",
  },
  {
    title: "시간표와 마감이, 한 주에 한눈에",
    body: "문장 한 줄로 일정을 넣고, 시험과 과제는 D-day로 위에 모아 보여 줘요.",
    src: "/landing/app-calendar.jpg",
    width: 2880,
    height: 1800,
    alt: "과목 색으로 수업이 표시된 주간 일정 화면과 위쪽의 시험·과제 D-day 줄",
  },
  {
    title: "과목마다, 넣기부터 복습까지 몇 단계 남았는지",
    body: "과목 카드에 다음에 할 일이 버튼으로 바로 보여요.",
    src: "/landing/app-study.jpg",
    width: 2880,
    height: 1800,
    alt: "과목별로 넣기, 요약, 문제, 복습 단계 막대와 다음 할 일 버튼이 있는 공부 화면",
  },
  {
    title: "요약의 p.6을 누르면, 원문 그 페이지로",
    body: "PDF와 요약을 나란히 두고 근거를 바로 확인해요.",
    src: "/landing/product-material-split.jpg",
    width: 2540,
    height: 1428,
    alt: "왼쪽에 강의 PDF, 오른쪽에 페이지 번호가 붙은 요약이 나란히 있는 화면",
  },
  {
    title: "틀린 문제는 근거와 함께, 다시 한 번",
    body: "풀이가 끝나면 자료 속 근거와 해설을 보여 줘요.",
    src: "/landing/product-quiz.jpg",
    width: 2540,
    height: 1428,
    alt: "객관식 문제와 해설, 원문 근거 페이지가 보이는 문제 풀이 화면",
  },
  {
    title: "과제 공지를 넣으면, 제출 조건이 표로",
    body: "마감, 분량, 형식, 감점 조건을 정리하고 초안 준비까지 이어 가요.",
    src: "/landing/app-tools.jpg",
    width: 2880,
    height: 1800,
    alt: "과제 공지를 넣으면 조건표를 만드는 단계와 도구 목록이 보이는 도구 화면",
  },
] as const;

/** 실제 화면을 가로로 넘겨 보는 하이라이트. 스와이프·버튼·키보드 스크롤 모두 지원. */
export function Highlights() {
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
    const tile = rail?.firstElementChild as HTMLElement | null;
    if (!rail || !tile) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rail.scrollBy({
      left: direction * (tile.offsetWidth + 20),
      behavior: reduce ? "auto" : "smooth",
    });
  }

  return (
    <section id="highlights" className={styles.highlights} aria-labelledby="highlights-title">
      <div className={styles.highlightsHead}>
        <h2 id="highlights-title" className={styles.headline}>
          지금 쓰는 화면 그대로
        </h2>
        <div className={styles.railNav}>
          <button
            type="button"
            className={styles.railBtn}
            onClick={() => move(-1)}
            disabled={edge.start}
            aria-label="이전 화면"
          >
            <ChevronLeft size={20} aria-hidden />
          </button>
          <button
            type="button"
            className={styles.railBtn}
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
        {TILES.map((tile) => (
          <li key={tile.src} className={styles.tile}>
            <figure className="m-0">
              <figcaption>
                {tile.title}
                <span>{tile.body}</span>
              </figcaption>
              <div className={styles.tileShot}>
                <Image
                  src={tile.src}
                  alt={tile.alt}
                  width={tile.width}
                  height={tile.height}
                  sizes="(max-width: 1100px) 78vw, 860px"
                />
              </div>
            </figure>
          </li>
        ))}
      </ul>
    </section>
  );
}
