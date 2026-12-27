"use client";

import { type CSSProperties, useEffect, useRef } from "react";
import { ARCH_INKS, type ArchTone, dayShadow, dayStone } from "@/lib/course-arch";
import places from "../dashboard/arch-stones.json";
import styles from "./landing.module.css";

/** The same Wednesday as in the phone pictures further down (public/landing/home-phone-*). */
const DAY: Array<{ time: string; name: string[]; tone: ArchTone }> = [
  { time: "9:00", name: ["자료구조"], tone: "blue" },
  { time: "13:00", name: ["확률과", "통계"], tone: "green" },
  { time: "15:00", name: ["팀플", "회의"], tone: "purple" },
  { time: "17:00", name: ["카페", "알바"], tone: "orange" },
  { time: "23:59", name: ["스택", "보고서"], tone: "blue" },
];
const LAYOUT = places["5"];
const percent = (share: number) => `${(share * 100).toFixed(2)}%`;

/** The home timetable's arch, one day of a student. Stones land once, and hop when touched. */
export function HeroArch() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const arch = ref.current;
    if (!arch) return;
    const press = (event: PointerEvent) => {
      const stone = (event.target as Element).closest<HTMLElement>("[data-stone]");
      if (!stone || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const side = (Number(stone.dataset.stone) - 2) * 4;
      stone.animate(
        [
          { translate: "0 0", easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" },
          { translate: `${side}px -16px`, offset: 0.4, easing: "cubic-bezier(0.4, 0, 0.3, 1)" },
          { translate: "0 0" },
        ],
        { duration: 420 },
      );
    };
    // `click`, so a finger that only scrolls past does not move a stone.
    arch.addEventListener("click", press as EventListener);
    return () => arch.removeEventListener("click", press as EventListener);
  }, []);

  const [left, top, right, bottom] = LAYOUT.box;
  return (
    <div
      className={styles.heroArch}
      style={
        {
          "--left": left,
          "--top": top,
          "--wide": (right - left).toFixed(4),
          "--high": (bottom - top).toFixed(4),
        } as CSSProperties
      }
    >
      <div
        ref={ref}
        role="img"
        aria-label="하루 일정이 돌 다섯 개로 쌓인 아치. 9시 자료구조, 13시 확률과 통계, 15시 팀플 회의, 17시 카페 알바, 23시 59분 스택 보고서."
      >
        {/* biome-ignore lint/performance/noImgElement: a layer of the picture, sized by CSS */}
        <img className={styles.heroShadow} src={dayShadow(5)} alt="" />
        {DAY.map(({ time, name, tone }, i) => {
          const { at, face, room } = LAYOUT.stones[i];
          return (
            <span
              key={time}
              data-stone={i}
              className={styles.heroStone}
              style={{ "--i": i } as CSSProperties}
            >
              {/* biome-ignore lint/performance/noImgElement: a layer of the picture, sized by CSS */}
              <img
                src={dayStone(5, i, tone)}
                alt=""
                fetchPriority="high"
                style={{ left: percent(at[0]), top: percent(at[1]), width: percent(at[2]) }}
              />
              <span
                className={styles.heroFace}
                style={{
                  left: percent(face[0]),
                  top: percent(face[1]),
                  width: percent(room[0]),
                  height: percent(room[1]),
                  color: ARCH_INKS[tone],
                }}
              >
                <small>{time}</small>
                {name.map((line) => (
                  <b key={line}>{line}</b>
                ))}
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
