import Link from "next/link";
import type { Deadline } from "./home-model";

/** The next exams, assignments and presentations with a big D-day. */
export function DeadlinesCard({ items }: { items: Deadline[] }) {
  if (items.length === 0) return null;

  return (
    <section
      aria-labelledby="deadlines-title"
      className="glass-card home-glass px-[18px] pt-[18px] pb-2"
    >
      <h3 id="deadlines-title" className="text-[18px] wght-600 tracking-[-0.015em]">
        다가오는 것
      </h3>
      <ul aria-label="다가오는 시험과 마감" className="m-0 mt-1 list-none p-0">
        {items.map((d) => (
          <li key={d.id} className="border-b border-line last:border-b-0">
            <Link
              href={d.href}
              className="grid min-h-14 grid-cols-[minmax(64px,auto)_minmax(0,1fr)] items-center gap-3.5 py-3"
            >
              <span
                className={`text-[28px] leading-none wght-600 tabular-nums tracking-[-0.03em] ${d.kind === "exam" ? "home-warn" : "text-fg"}`}
              >
                {d.dDay}
              </span>
              <span className="min-w-0">
                <span className="block break-keep text-[16px] leading-[1.35] wght-500 [overflow-wrap:anywhere]">
                  {d.title}
                </span>
                <span className="block break-keep text-[13px] text-fg-muted [overflow-wrap:anywhere]">
                  {d.kindLabel} · {d.when}
                  {d.place ? ` · ${d.place}` : ""}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
