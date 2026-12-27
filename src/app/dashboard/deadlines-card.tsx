import Link from "next/link";
import { Chevron } from "@/components/group";
import ui from "@/components/group.module.css";
import { cn } from "@/lib/utils";
import type { Deadline } from "./home-model";

/** The next exams, assignments and presentations, with the date as the icon. */
export function DeadlinesCard({ items }: { items: Deadline[] }) {
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="deadlines-title">
      <div className={ui.caption}>
        <h2 id="deadlines-title">다가오는 시험과 마감</h2>
        <Link href="/dashboard/today">오늘 할 일</Link>
      </div>
      <ul aria-label="다가오는 시험과 마감" className={ui.group}>
        {items.map((item) => (
          <li key={item.id}>
            <Link href={item.href} className={ui.row}>
              <span className={cn(ui.tile, ui.leaf)} aria-hidden="true">
                <small>{item.weekday}</small>
                <b>{item.day}</b>
              </span>
              <span className="min-w-0">
                <span className={ui.rowTitle}>{item.title}</span>
                <span className={ui.rowSub}>
                  <span className="sr-only">{item.when} </span>
                  {[`${item.kindLabel} ${item.time}`, item.place].filter(Boolean).join(", ")}
                </span>
              </span>
              <span className={ui.rowEnd} data-soon={item.days <= 1 || undefined}>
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
