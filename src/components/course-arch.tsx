"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import { type ArchStage, type ArchTone, archImage, archTone } from "@/lib/course-arch";
import { cn } from "@/lib/utils";
import styles from "./course-arch.module.css";

const seenKey = (courseId: string) => `arch-stage:${courseId}`;

/** A course as an arch of four stones, one placed for each finished study step. */
export function CourseArch({
  name,
  color,
  tone = archTone(name ?? "", color),
  stage,
  small = false,
  courseId,
  className,
}: {
  name?: string;
  color?: string | null;
  tone?: ArchTone;
  stage: ArchStage;
  small?: boolean;
  /** Remembers the last stage seen here, and drops the new stone in when it has grown. */
  courseId?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(stage);

  useEffect(() => {
    setShown(stage);
    if (!courseId) return;
    let before = stage;
    try {
      const saved = localStorage.getItem(seenKey(courseId));
      if (saved !== null) before = Math.min(4, Math.max(0, Number(saved) || 0)) as ArchStage;
      localStorage.setItem(seenKey(courseId), String(stage));
    } catch {
      return; // Storage can be blocked; the arch simply appears finished.
    }
    if (before >= stage || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setShown(before);
    // Decode first so the stone never lands on an empty frame.
    const next = new Image();
    let timer: ReturnType<typeof setTimeout>;
    const land = () => {
      timer = setTimeout(() => {
        setShown(stage);
        ref.current?.animate(
          [
            { scale: "1.05 0.93" },
            { scale: "0.97 1.05", offset: 0.4 },
            { scale: "1.01 0.99", offset: 0.7 },
            { scale: "1" },
          ],
          { duration: 520, easing: "ease-out" },
        );
      }, 450);
    };
    next.onload = land;
    next.onerror = land;
    const theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    next.src = archImage(tone, stage, theme, small);
    return () => {
      next.onload = null;
      next.onerror = null;
      clearTimeout(timer);
    };
  }, [courseId, stage, tone, small]);

  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={cn(styles.arch, className)}
      data-stage={shown}
      style={
        {
          "--light": `url(${archImage(tone, shown, "light", small)})`,
          "--dark": `url(${archImage(tone, shown, "dark", small)})`,
        } as CSSProperties
      }
    />
  );
}
