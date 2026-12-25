import Link from "next/link";
import type { CSSProperties } from "react";
import { CourseArch } from "@/components/course-arch";
import { shelfColumns } from "@/lib/course-arch";
import styles from "./review.module.css";

export interface ReviewShelfItem {
  id: string;
  href: string;
  name: string;
  color?: string | null;
  /** Named only when courses of several terms stand together. */
  term?: string | null;
  today: number;
  wrong: number;
  upcoming: number;
}

/** Every course with something to review; a stone is missing where today has questions. */
export function ReviewShelf({ items }: { items: ReviewShelfItem[] }) {
  return (
    <ul
      className={styles.shelf}
      style={{ "--per-row": shelfColumns(items.length, 4) } as CSSProperties}
    >
      {items.map((item) => (
        <li key={item.id}>
          <Link href={item.href}>
            <CourseArch
              name={item.name}
              color={item.color}
              stage={4}
              loose={item.today > 0}
              small
              className={styles.thumb}
            />
            {item.name}
            {item.term && <small>{item.term}</small>}
            <small>{status(item)}</small>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The one number that matters for a course right now. */
function status({ today, wrong, upcoming }: ReviewShelfItem) {
  if (today > 0) return `오늘 ${today}문제`;
  if (wrong > 0) return `남은 오답 ${wrong}`;
  return upcoming > 0 ? `예정 ${upcoming}` : "복습 끝";
}
