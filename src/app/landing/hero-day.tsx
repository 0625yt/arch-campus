"use client";

import { useState } from "react";
import { type ClayLabel, ClayStage } from "@/components/clay-stage/clay-stage";
import { type ClayBlock, towerView } from "@/components/clay-stage/scene";
import styles from "./landing.module.css";

/** The same Wednesday as in the phone pictures further down (public/landing/home-phone-*). */
const DAY: Array<ClayBlock & { time: string; name: string }> = [
  { id: "a", time: "9:00", name: "자료구조", tone: "blue", h: 0.8 },
  { id: "gap", time: "", name: "빈 시간 2시간 30분", h: 0.5 },
  { id: "b", time: "13:00", name: "확률과 통계", tone: "green", h: 0.8 },
  { id: "c", time: "15:00", name: "팀플 회의", tone: "purple", h: 0.56 },
  { id: "d", time: "17:00", name: "카페 알바", tone: "orange", h: 1.1 },
  { id: "e", time: "23:59까지", name: "스택 보고서", tone: "blue", h: 0.44 },
];

/** The home timetable: one day of a student, a block for each plan. A press picks one. */
export function HeroDay() {
  const [pick, setPick] = useState("b");
  const blocks = DAY.toReversed().map(({ id, tone, h }) => ({ id, tone, h, on: id === pick }));
  const labels = DAY.map(
    ({ id, time, name }): ClayLabel => ({
      id,
      at: "side",
      on: id === pick,
      plain: id === "gap",
      content: (
        <span className={styles.heroName}>
          {name}
          {time && <small>{time}</small>}
        </span>
      ),
    }),
  );
  return (
    <ClayStage
      className={styles.heroStage}
      scene={{ towers: [{ id: "day", blocks }], view: towerView(blocks, { sx: 0.35 }) }}
      labels={labels}
      onPick={(id) => id !== "gap" && setPick(id)}
      label="하루 일정이 블록으로 쌓인 시간표"
    />
  );
}
