import type { CSSProperties } from "react";
import type { StackStage } from "@/components/clay-stage/stack";
import { type ArchTone, archTone } from "@/lib/course-arch";
import { cn } from "@/lib/utils";
import styles from "./course-stack.module.css";

const url = (name: string) => `url(/clay/${name}.webp)`;

/**
 * A still picture of a course: four slabs of glass, one filled with clay for each finished study
 * step. Screens about one course show the same blocks live, with ClayStage.
 */
export function CourseStack({
  name,
  color,
  tone = archTone(name ?? "", color),
  stage,
  className,
}: {
  name?: string;
  color?: string | null;
  tone?: ArchTone;
  stage: StackStage;
  className?: string;
}) {
  const file = stage === 0 ? "empty" : `${tone}-${stage}`;
  return (
    <span
      aria-hidden="true"
      className={cn(styles.stack, className)}
      style={
        {
          "--light": url(file),
          "--dark": url(stage === 4 ? file : `${file}-dark`),
        } as CSSProperties
      }
    />
  );
}
