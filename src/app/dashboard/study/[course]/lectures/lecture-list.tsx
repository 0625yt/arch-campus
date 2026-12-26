import { ChevronRight } from "lucide-react";
import Link from "next/link";
import plain from "@/components/plain.module.css";
import type { LectureRecordingSummary } from "@/lib/data/lecture-recordings";
import { spokenLength } from "@/lib/lecture-highlights";

const day = new Intl.DateTimeFormat("ko-KR", { day: "numeric", timeZone: "Asia/Seoul" });
const weekday = new Intl.DateTimeFormat("ko-KR", { weekday: "short", timeZone: "Asia/Seoul" });
const month = new Intl.DateTimeFormat("ko-KR", {
  year: "numeric",
  month: "long",
  timeZone: "Asia/Seoul",
});

const STATUS = {
  uploading: "올리는 중",
  processing: "정리하는 중",
  ready: null,
  error: "다시 시도해 주세요",
} as const;

/** Past lectures by month: the date to find it, one line on what was taught. */
export function LectureList({
  courseId,
  recordings,
}: {
  courseId: string;
  recordings: LectureRecordingSummary[];
}) {
  if (!recordings.length) return null;
  const months = new Map<string, LectureRecordingSummary[]>();
  for (const recording of recordings) {
    const key = month.format(new Date(recording.recordedAt));
    months.set(key, [...(months.get(key) ?? []), recording]);
  }
  return (
    <section aria-label="지난 녹음" className="mt-10">
      {[...months].map(([label, items]) => (
        <div key={label} className="mb-8">
          <h2 className={plain.title}>{label}</h2>
          <ul className={plain.rows}>
            {items.map((item) => {
              const status = STATUS[item.status];
              return (
                <li key={item.id}>
                  <Link
                    href={`/dashboard/study/${courseId}/lectures/${item.id}`}
                    className="flex items-center gap-4 py-4"
                  >
                    <span className="w-10 shrink-0 text-center">
                      <span className="block text-[26px] leading-none wght-700 tracking-[-0.03em] text-fg">
                        {day.format(new Date(item.recordedAt)).replace("일", "")}
                      </span>
                      <span className="mt-1 block text-[13px] text-fg-muted">
                        {weekday.format(new Date(item.recordedAt))}
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-keep text-[17px] leading-[23px] tracking-[-0.03em] wght-560 text-fg [overflow-wrap:anywhere]">
                        {item.title}
                      </span>
                      <span className="mt-1 block break-keep text-[14px] leading-[20px] tracking-[-0.015em] text-sub">
                        {status ? (
                          <span
                            className={
                              item.status === "error" ? "text-urgent-strong" : "text-accent"
                            }
                          >
                            {status}
                          </span>
                        ) : (
                          (item.headline ?? spokenLength(item.durationSeconds))
                        )}
                      </span>
                    </span>
                    <ChevronRight size={18} className="shrink-0 text-fg-subtle" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
