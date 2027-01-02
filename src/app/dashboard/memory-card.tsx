import Link from "next/link";
import ui from "@/components/group.module.css";
import type { CourseMemory } from "@/lib/memory-curve";
import styles from "./home.module.css";

/** How much of each course is still in the student's head, from review history. */
export function MemoryCard({ courses }: { courses: CourseMemory[] }) {
  const rows = courses.filter((c) => c.retention !== null);
  if (rows.length === 0) return null;
  const due = rows.reduce((sum, c) => sum + c.dueCount, 0);

  return (
    <section aria-labelledby="memory-title">
      <div className={styles.memoryHead}>
        <h2 id="memory-title" className={ui.rowTitle}>
          기억하고 있는 양
        </h2>
        <span className={ui.rowEnd}>{due > 0 ? `카드 ${due}장 복습할 때` : "모두 복습했어요"}</span>
      </div>
      <ul className={styles.memory}>
        {rows.map((course) => {
          const pct = course.retention ?? 0;
          const body = (
            <>
              <b data-low={pct < 50 || undefined}>
                {pct}
                <small>%</small>
              </b>
              <span className={ui.rowSub}>{course.courseName}</span>
            </>
          );
          return (
            <li key={course.courseId}>
              {course.dueCount > 0 ? (
                <Link
                  href={`/dashboard/review?course=${encodeURIComponent(course.courseId)}`}
                  aria-label={`${course.courseName} ${pct}%, ${course.dueCount}장 복습하기`}
                  className={styles.memoryCourse}
                >
                  {body}
                </Link>
              ) : (
                <div className={styles.memoryCourse}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
