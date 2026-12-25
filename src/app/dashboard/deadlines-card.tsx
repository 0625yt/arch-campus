import Link from "next/link";
import { cn } from "@/lib/utils";
import styles from "./home.module.css";
import type { Deadline } from "./home-model";
import { Chevron } from "./home-parts";

/** The next exams, assignments and presentations, with the date as the icon. */
export function DeadlinesCard({ items }: { items: Deadline[] }) {
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="deadlines-title">
      <div className={styles.caption}>
        <h2 id="deadlines-title">다가오는 시험과 마감</h2>
      </div>
      <ul aria-label="다가오는 시험과 마감" className={styles.group}>
        {items.map((item) => (
          <li key={item.id}>
            <Link href={item.href} className={styles.row}>
              <span className={cn(styles.tile, styles.leaf)} aria-hidden="true">
                <small>{item.weekday}</small>
                <b>{item.day}</b>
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
                <Chevron />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
