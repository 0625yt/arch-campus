"use client";

import Link from "next/link";
import { useState } from "react";
import plain from "@/components/plain.module.css";
import type { LectureRecordingSummary } from "@/lib/data/lecture-recordings";

const day = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  timeZone: "Asia/Seoul",
});
const FIRST = 3;

/** Everything the professor said would be on the exam, across the term's lectures. */
export function LectureExamPoints({
  courseId,
  recordings,
}: {
  courseId: string;
  recordings: LectureRecordingSummary[];
}) {
  const [all, setAll] = useState(false);
  const points = recordings.flatMap((recording) =>
    recording.examPoints.map((item) => ({ ...item, recording })),
  );
  if (!points.length) return null;
  const shown = all ? points : points.slice(0, FIRST);
  return (
    <section aria-labelledby="exam-points-title" className="mt-12">
      <h2 id="exam-points-title" className={plain.title}>
        시험에 나온다고 한 곳
      </h2>
      <p className={plain.lead}>교수님이 직접 말한 것만 모았어요. 누르면 그 순간으로 가요.</p>
      <ul className={plain.rows}>
        {shown.map(({ recording, at, point, quote }) => (
          <li key={`${recording.id}-${at}-${point}`}>
            <Link
              href={`/dashboard/study/${courseId}/lectures/${recording.id}?t=${Math.floor(at)}`}
              className="block py-3.5 [overflow-wrap:anywhere]"
            >
              <span className={plain.name}>{point}</span>
              <span className={plain.sub}>
                {day.format(new Date(recording.recordedAt))} “{quote}”
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {points.length > FIRST ? (
        <button type="button" onClick={() => setAll(!all)} className={plain.plainButton}>
          {all ? "접기" : `${points.length - FIRST}개 더 보기`}
        </button>
      ) : null}
    </section>
  );
}
