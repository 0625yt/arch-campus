"use client";

import { useRouter } from "next/navigation";
import { ClayStage } from "@/components/clay-stage/clay-stage";
import { towerView } from "@/components/clay-stage/scene";
import { stackBlocks } from "@/components/clay-stage/stack";
import type { RailStep } from "@/components/step-rail";
import type { ArchStage, ArchTone } from "@/lib/course-arch";
import styles from "./course.module.css";

/** The course's four study steps as one tower. Each step opens where that step is done. */
export function CourseTower({
  courseId,
  name,
  tone,
  stage,
  steps,
}: {
  courseId: string;
  name: string;
  tone: ArchTone;
  stage: ArchStage;
  /** In study order, each with the page it opens. */
  steps: Array<Pick<RailStep, "label" | "state" | "sub"> & { href: string }>;
}) {
  const router = useRouter();
  const blocks = stackBlocks(courseId, tone, stage).map((block, index) => ({
    ...block,
    h: 0.72,
    on: steps[index].state === "now",
  }));
  return (
    <ClayStage
      className={styles.tower}
      scene={{ towers: [{ id: courseId, tone, blocks }], view: towerView(blocks, { sx: 0.32 }) }}
      label={`${name} 공부 단계`}
      labels={steps.map((step, index) => ({
        id: blocks[index].id,
        at: "side",
        on: step.state === "now",
        href: step.href,
        name: `${step.label} ${step.sub}${step.state === "done" ? ", 끝남" : step.state === "now" ? ", 지금 할 단계" : ""}`,
        content: (
          <span className={styles.step}>
            {step.label} <small>{step.sub}</small>
          </span>
        ),
      }))}
      onPick={(id) => {
        const step = steps[blocks.findIndex((block) => block.id === id)];
        if (!step) return;
        if (step.href.startsWith("#"))
          document.querySelector(step.href)?.scrollIntoView({ block: "start" });
        else router.push(step.href);
      }}
    />
  );
}
