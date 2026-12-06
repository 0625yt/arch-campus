import Link from "next/link";
import { type CourseMemory, decayCurvePath } from "@/lib/memory-curve";

/** How much of each course is still in the student's head, from review history. */
export function MemoryCard({ courses }: { courses: CourseMemory[] }) {
  const rows = courses.filter((c) => c.retention !== null);
  if (rows.length === 0) return null;

  return (
    <section
      aria-labelledby="memory-title"
      className="glass-card home-glass px-[18px] pt-[18px] pb-3"
    >
      <h3 id="memory-title" className="text-[18px] wght-600 tracking-[-0.015em]">
        머릿속에 남은 양
      </h3>
      <p className="mt-0.5 mb-1.5 break-keep text-[14px] text-fg-muted">
        복습 기록으로 계산해요. 시간이 지나면 조금씩 줄어요
      </p>
      <ul className="m-0 list-none p-0">
        {rows.map((c) => {
          const pct = c.retention ?? 0;
          const low = pct < 50;
          return (
            <li
              key={c.courseId}
              className="grid grid-cols-[minmax(0,1fr)_84px_58px] items-center gap-2.5 border-b border-line py-3 last:border-b-0"
            >
              <div className="min-w-0">
                <span className="block break-keep text-[16px] leading-[1.35] wght-500 [overflow-wrap:anywhere]">
                  {c.courseName}
                </span>
                <span className="block text-[13px] text-fg-muted">
                  카드 {c.cardCount}장{c.dueCount > 0 ? ` · 복습할 것 ${c.dueCount}장` : ""}
                </span>
              </div>
              <svg viewBox="0 0 84 34" aria-hidden="true" className="block h-[34px] w-[84px]">
                <path
                  d={`${decayCurvePath(pct)}L84 34L0 34Z`}
                  fill="currentColor"
                  opacity=".1"
                  className={low ? "home-warn" : "text-accent"}
                />
                <path
                  d={decayCurvePath(pct)}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={low ? "home-warn" : "text-accent"}
                />
              </svg>
              <span
                className={`text-right text-[24px] leading-none wght-600 tabular-nums tracking-[-0.03em] ${low ? "home-warn" : ""}`}
              >
                {pct}%
              </span>
              {low && (
                <Link
                  href="/dashboard/review"
                  className="home-warn-soft col-span-full inline-flex min-h-11 items-center justify-self-start rounded-full px-4 text-[14px] wght-600"
                >
                  지금 복습하기
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
