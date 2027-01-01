"use client";

import { useRouter } from "next/navigation";
import { ClayStage } from "@/components/clay-stage/clay-stage";
import { towerView } from "@/components/clay-stage/scene";
import { archTone } from "@/lib/course-arch";
import styles from "./review.module.css";
import type { ReviewCourse } from "./review-courses";

/** Today's review as one pile: a block per course, thicker the more questions it holds. */
export function ReviewPile({ courses }: { courses: ReviewCourse[] }) {
  const router = useRouter();
  // The heaviest lies at the bottom.
  const blocks = courses.map((course) => ({
    id: course.id,
    tone: archTone(course.name, course.color),
    h: Math.min(1.25, 0.42 + course.today * 0.09),
  }));
  return (
    <ClayStage
      className={styles.pile}
      scene={{ towers: [{ id: "pile", blocks }], view: towerView(blocks, { sx: 0.32 }) }}
      label="오늘 복습할 과목"
      labels={courses.toReversed().map((course) => ({
        id: course.id,
        at: "side",
        href: course.href,
        content: (
          <span className={styles.name}>
            <b>{course.name}</b>
            <small>{course.today}문제</small>
          </span>
        ),
      }))}
      onPick={(id) => {
        const course = courses.find((item) => item.id === id);
        if (course) router.push(course.href);
      }}
    />
  );
}
