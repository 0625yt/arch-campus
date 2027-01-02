import Image from "next/image";
import type { CSSProperties } from "react";
import { type ArchTone, archButton } from "@/lib/course-arch";
import styles from "./tool-form.module.css";

const TONES: Record<string, ArchTone> = {
  presentation: "orange",
  "exam-cram": "pink",
  custom: "teal",
};

/** The stone colour of a tool, as the variables that ToolSteps and the form buttons read. */
export const toolTone = (tool: string) => archButton(TONES[tool] ?? "blue") as CSSProperties;

/** The name of a tool beside the object that stands for it on the tools page. */
export function ToolHead({ tool, title, sub }: { tool: string; title: string; sub: string }) {
  return (
    <header className={styles.head}>
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      <Image
        src={`/clay/tools/${tool}.webp`}
        alt=""
        width={480}
        height={480}
        sizes="160px"
        className={styles.object}
      />
    </header>
  );
}

/** Where you are in a tool: one stone laid for each step. */
export function ToolSteps({
  labels,
  step,
  label = "진행 단계",
}: {
  labels: readonly string[];
  /** Index of the current step, from 0. */
  step: number;
  label?: string;
}) {
  return (
    <ol aria-label={label} className={styles.steps}>
      {labels.map((name, index) => (
        <li
          key={name}
          aria-current={index === step ? "step" : undefined}
          data-done={index < step || undefined}
        >
          {name}
          {index < step && <span className="sr-only"> 완료</span>}
        </li>
      ))}
    </ol>
  );
}
