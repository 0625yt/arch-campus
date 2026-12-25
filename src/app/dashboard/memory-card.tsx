import Link from "next/link";
import type { CourseMemory } from "@/lib/memory-curve";
import styles from "./home.module.css";

const RADIUS = 20.5;
const LENGTH = 2 * Math.PI * RADIUS;

/** How much of each course is still in the student's head, from review history. */
export function MemoryCard({ courses }: { courses: CourseMemory[] }) {
  const rows = courses.filter((c) => c.retention !== null);
  if (rows.length === 0) return null;

  return (
    <section aria-labelledby="memory-title">
      <div className={styles.sectionHead}>
        <h2 id="memory-title" className={styles.sectionTitle}>
          머릿속에 남은 양
        </h2>
      </div>
      <p className={styles.rowSub}>복습 기록으로 계산해요. 시간이 지나면 조금씩 줄어요</p>
      <ul className={styles.rows}>
        {rows.map((course) => {
          const pct = course.retention ?? 0;
          const low = pct < 50;
          const tone = low ? "var(--color-step-quiz)" : "var(--color-accent)";
          return (
            <li key={course.courseId} className={styles.row}>
              <span className={styles.ring}>
                <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true">
                  <circle cx="24" cy="24" r={RADIUS} stroke={tone} strokeWidth="6" opacity="0.16" />
                  <circle
                    cx="24"
                    cy="24"
                    r={RADIUS}
                    stroke={tone}
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={`${(pct / 100) * LENGTH} ${LENGTH}`}
                  />
                </svg>
                <span className={styles.ringValue}>
                  {pct}
                  <span className="sr-only">%</span>
                </span>
              </span>
              <span className="min-w-0">
                <span className={styles.rowTitle}>{course.courseName}</span>
                <span className={styles.rowSub}>
                  {course.dueCount > 0
                    ? `카드 ${course.cardCount}장 중 ${course.dueCount}장 복습할 때`
                    : `카드 ${course.cardCount}장`}
                </span>
              </span>
              {course.dueCount > 0 && (
                <Link
                  href={`/dashboard/review?course=${encodeURIComponent(course.courseId)}`}
                  aria-label={`${course.courseName} 복습하기`}
                  className={styles.reviewLink}
                  data-low={low || undefined}
                >
                  복습
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
