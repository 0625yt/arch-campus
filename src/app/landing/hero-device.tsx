"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import styles from "./home.module.css";

/**
 * 히어로 아래 실제 홈 화면(컴퓨터)과 휴대폰 화면. 스크롤하면 기울어진 화면이 정면으로 펴진다.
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
          src="/landing/app-home.jpg"
          alt="arch 홈 화면. 내일 첫 수업, 문장으로 일정 추가, 오늘 흐름과 이번 주 시간표가 한 화면에 보인다."
          width={2880}
          height={1800}
          priority
          sizes="(max-width: 639px) 1px, (max-width: 1160px) 100vw, 1120px"
        />
      </div>
      <div className={styles.heroPhone}>
        <Image
          src="/landing/app-home-phone.jpg"
          alt="휴대폰으로 연 arch 홈 화면. 다음 수업과 복습할 카드 수가 맨 위에 보인다."
          width={780}
          height={1688}
          sizes="(max-width: 639px) 68vw, 240px"
        />
      </div>
    </div>
  );
}
