"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import styles from "./home.module.css";

/**
 * 히어로 아래 실제 캘린더 화면. 스크롤하면 기울어진 화면이 정면으로 펴진다.
 * 동작 줄이기 설정이면 처음부터 펴진 상태(CSS가 transform 제거).
 */
export function HeroDevice() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight;
      // 화면 상단이 뷰포트 아래쪽(90%)에서 위쪽(25%)까지 오는 동안 1 → 0
      const t = Math.min(1, Math.max(0, (rect.top - vh * 0.25) / (vh * 0.65)));
      el.style.setProperty("--tilt", t.toFixed(3));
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

  return (
    <div ref={ref} className={styles.heroDevice}>
      <div className={styles.heroGlow} aria-hidden />
      <div className={styles.heroScreen}>
        <Image
          src="/landing/product-calendar.png"
          alt="arch 일정 화면. 12월 달력에 수업, 과제 마감, 기말고사 기간이 과목 색으로 표시되어 있다."
          width={2880}
          height={1800}
          priority
          sizes="(max-width: 1160px) 100vw, 1120px"
        />
      </div>
    </div>
  );
}
