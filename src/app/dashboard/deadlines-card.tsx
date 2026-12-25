import Link from "next/link";
import styles from "./home.module.css";
import type { Deadline } from "./home-model";

/** The next exams, assignments and presentations as calendar leaves with the days left. */
export function DeadlinesCard({ items }: { items: Deadline[] }) {
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="deadlines-title">
      <div className={styles.sectionHead}>
        <h2 id="deadlines-title" className={styles.sectionTitle}>
          다가오는 시험과 마감
        </h2>
      </div>
      <ul aria-label="다가오는 시험과 마감" className={styles.rows}>
        {items.map((item) => (
          <li key={item.id}>
            <Link href={item.href} className={styles.row}>
              <span
                className={styles.leaf}
                data-exam={item.kindLabel === "시험" || undefined}
                aria-hidden="true"
              >
                <span className={styles.leafDay}>{item.weekday}</span>
                <span className={styles.leafDate}>{item.day}</span>
              </span>
              <span className="min-w-0">
                <span className={styles.rowTitle}>{item.title}</span>
                <span className={styles.rowSub}>
                  <span className="sr-only">{item.when} </span>
                  {[`${item.kindLabel} ${item.time}`, item.place].filter(Boolean).join(", ")}
                </span>
              </span>
              <span className={styles.rowEnd} data-soon={item.days <= 1 || undefined}>
                {item.days === 0 ? "오늘" : item.days === 1 ? "내일" : `${item.days}일 뒤`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
