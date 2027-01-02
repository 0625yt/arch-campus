"use client";

import { ClayStage } from "@/components/clay-stage/clay-stage";
import { type ClayBlock, towerHeight } from "@/components/clay-stage/scene";
import styles from "./landing.module.css";
import { ARCH_HOURS, CHORES, MANUAL_HOURS } from "./offer";

/** A block is as thick as the hours it stands for, so the two towers can be compared by eye. */
const PER_HOUR = 0.13;
const MANUAL: ClayBlock[] = CHORES.map((chore) => ({
  id: `manual/${chore.tone}`,
  tone: chore.tone,
  h: Math.max(0.3, chore.manualHours * PER_HOUR),
}));
const WITH_ARCH: ClayBlock[] = [{ id: "arch/all", tone: "blue", h: ARCH_HOURS * PER_HOUR }];
const HIGH = towerHeight(MANUAL);

export function HourPiles() {
  return (
    <ClayStage
      className={styles.piles}
      scene={{
        towers: [
          { id: "manual", x: -1.9, blocks: MANUAL },
          { id: "arch", x: 1.9, blocks: WITH_ARCH },
        ],
        view: { tall: HIGH + 4.2, wide: 8, y: HIGH * 0.66, elevation: 0.36 },
      }}
      label="한 학기에 드는 시간"
      labels={[
        {
          id: "manual",
          at: "top",
          content: (
            <span className={styles.hours}>
              AI 채팅만 쓸 때 <b>{MANUAL_HOURS}시간</b>
            </span>
          ),
        },
        {
          id: "arch",
          at: "top",
          content: (
            <span className={styles.hours}>
              arch에서는 <b>{ARCH_HOURS}시간</b>
            </span>
          ),
        },
      ]}
    />
  );
}
