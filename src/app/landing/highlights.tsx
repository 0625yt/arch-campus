"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import styles from "./home.module.css";

const TILES = [
  {
    title: "시간표 사진 한 장이면, 한 학기 수업이 캘린더에",
    body: "과제·시험·학사 일정도 같은 달력에서 과목 색으로 구분돼요.",
    src: "/landing/product-calendar.png",
    width: 2880,
    height: 1800,
    alt: "과목별 색으로 수업과 마감이 표시된 월간 캘린더 화면",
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
    title: "정리한 자료에서, 연습 문제가 바로",
    body: "점수와 오답이 자료별로 쌓여 복습 흐름이 끊기지 않아요.",
    src: "/landing/product-material-practice.jpg",
    width: 2540,
    height: 1428,
    alt: "자료 아래에 만들어진 문제 세트와 최근 점수가 보이는 화면",
  },
  {
    title: "과제 조건 확인부터 발표 준비까지",
    body: "막혔을 때 꺼내 쓰는 도구들. 결과는 내 자료와 조건을 기준으로 해요.",
    src: "/landing/product-tools.png",
    width: 2880,
    height: 1800,
    alt: "과제 조건 확인, 발표 준비 등 학습 도구 목록 화면",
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
          실제 화면 그대로.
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
