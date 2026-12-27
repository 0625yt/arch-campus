"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import {
  type ArchStage,
  type ArchTone,
  archEmpty,
  archFull,
  archMask,
  archTone,
  stoneMask,
} from "@/lib/course-arch";
import { cn } from "@/lib/utils";
import styles from "./course-arch.module.css";

const seenKey = (courseId: string) => `arch-stage:${courseId}`;
const url = (path: string) => `url(${path})`;

/** The arch gives a little under the stone that has just landed. */
const SETTLE: Keyframe[] = [
  { scale: "1", easing: "ease-out" },
  { scale: "1.035 0.95", offset: 0.28, easing: "ease-in-out" },
  { scale: "0.985 1.022", offset: 0.62, easing: "ease-in-out" },
  { scale: "1" },
];
const FALL: Keyframe[] = [
  { translate: "0 -26%", rotate: "-5deg", opacity: 0, easing: "cubic-bezier(0.3, 0, 0.8, 0.4)" },
  { translate: "0 -17%", rotate: "-4deg", opacity: 1, offset: 0.35 },
  { translate: "0 0", rotate: "0deg", opacity: 1 },
];
const FALL_MS = 340;

/** A course as an arch of four stones, one placed for each finished study step. */
export function CourseArch({
  name,
  color,
  tone = archTone(name ?? "", color),
  stage,
  loose = false,
  small = false,
  courseId,
  className,
}: {
  name?: string;
  color?: string | null;
  tone?: ArchTone;
  stage: ArchStage;
  /** A finished arch with one stone lifted out: something here is due for review. */
  loose?: boolean;
  small?: boolean;
  /** Remembers the last stage seen here, and drops the new stone in when it has grown. */
  courseId?: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const dropRef = useRef<HTMLSpanElement>(null);
  /** The stone on its way down, while the arch still shows the stage before it. */
  const [landing, setLanding] = useState<1 | 2 | 3 | 4 | null>(null);

  useEffect(() => {
    setLanding(null);
    if (!courseId || stage === 0) return;
    try {
      const saved = localStorage.getItem(seenKey(courseId));
      localStorage.setItem(seenKey(courseId), String(stage));
      if (saved === null || Number(saved) >= stage) return;
    } catch {
      return; // Storage can be blocked; the arch simply appears finished.
    }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setLanding(stage);
  }, [courseId, stage]);

  useEffect(() => {
    const drop = dropRef.current;
    if (!landing || !drop) return;
    let stopped = false;
    const timer = setTimeout(async () => {
      // Decode first so the stone never falls as an empty frame.
      await Promise.all(
        [archFull(tone, small), stoneMask(landing, small)].map((src) => {
          const image = new Image();
          image.src = src;
          return image.decode().catch(() => {});
        }),
      );
      if (stopped) return;
      const fall = drop.animate(FALL, { duration: FALL_MS, fill: "both" });
      fall.onfinish = () => {
        setLanding(null);
        ref.current?.animate(SETTLE, { duration: 460 });
      };
    }, 420);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [landing, tone, small]);

  const placed = loose ? 4 : landing ? ((landing - 1) as ArchStage) : stage;
  const full = url(archFull(tone, small, loose));
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={cn(styles.arch, className)}
      data-stage={placed}
      style={
        placed < 4
          ? ({
              "--light": url(archEmpty("light", small)),
              "--dark": url(archEmpty("dark", small)),
            } as CSSProperties)
          : undefined
      }
    >
      {placed > 0 && (
        <span
          className={styles.stones}
          style={{
            backgroundImage: full,
            maskImage: placed < 4 ? url(archMask(placed as 1 | 2 | 3, small)) : undefined,
          }}
        />
      )}
      {landing && (
        <span
          ref={dropRef}
          className={cn(styles.stones, styles.landing)}
          style={{ backgroundImage: full, maskImage: url(stoneMask(landing, small)) }}
        />
      )}
    </span>
  );
}

/** An arch that is built while you watch: `placed` stones are in, the others are still white. */
export function BuildingArch({
  tone = "blue",
  placed,
  className,
}: {
  tone?: ArchTone;
  placed: ArchStage;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(styles.arch, className)}
      data-stage={placed}
      style={
        { "--light": url(archEmpty("light")), "--dark": url(archEmpty("dark")) } as CSSProperties
      }
    >
      {([1, 2, 3, 4] as const).map((n) => (
        <span
          key={n}
          className={cn(styles.stones, styles.part)}
          data-placed={n <= placed || undefined}
          style={{ backgroundImage: url(archFull(tone)), maskImage: url(stoneMask(n)) }}
        />
      ))}
    </span>
  );
}
