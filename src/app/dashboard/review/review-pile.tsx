import Link from "next/link";
import type { CSSProperties } from "react";
import { archTone, type PileSize, pileStone } from "@/lib/course-arch";
import styles from "./review.module.css";
import type { ReviewCourse } from "./review-courses";

/** Stones the page can stack before the pile leaves the first screen. */
export const PILE_MAX = 5;

const sizeOf = (count: number): PileSize => (count >= 5 ? "thick" : count >= 2 ? "mid" : "thin");

/** Today's review as one pile: a stone per course, thicker the more questions it holds. */
export function ReviewPile({ courses }: { courses: ReviewCourse[] }) {
  return (
    <ul className={styles.pile} aria-label="오늘 복습할 과목">
      {courses.map((course, i) => {
        const size = sizeOf(course.today);
        return (
          <li
            key={course.id}
            data-size={size}
            // The heaviest stone lies at the bottom and lands first.
            style={{ zIndex: i + 1, "--nth": i } as CSSProperties}
          >
            <Link href={course.href}>
              {/* biome-ignore lint/performance/noImgElement: small pre-sized local picture */}
              <img
                src={pileStone(archTone(course.name, course.color), size)}
                alt=""
                width={480}
                height={480}
              />
              <span>
                {course.name} <b>{course.today}문제</b>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
