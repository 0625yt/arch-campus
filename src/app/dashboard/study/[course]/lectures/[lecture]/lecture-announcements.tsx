"use client";

import Link from "next/link";
import { useId, useState } from "react";
import plain from "@/components/plain.module.css";
import form from "@/components/tool-form.module.css";
import { clientErrorMessage } from "@/lib/client-error";
import { kstDateKeyToIso } from "@/lib/kst";
import { announcementEventIds } from "@/lib/lecture-notes-text";
import { formatClock, type LectureAnnouncement } from "@/lib/lecture-recording";

const dayLabel = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: "Asia/Seoul",
});

/** Dates the professor mentioned. The student checks the day before it goes on the calendar. */
export function LectureAnnouncements({
  lectureId,
  courseId,
  items,
  added,
  onPlay,
}: {
  lectureId: string;
  courseId: string;
  items: LectureAnnouncement[];
  /** Calendar entries already made from this lecture. */
  added: string[];
  onPlay: (time: number) => void;
}) {
  if (!items.length) return null;
  const eventIds = announcementEventIds(lectureId, items);
  return (
    <section aria-labelledby="notice-title">
      <h2 id="notice-title" className={plain.title}>
        수업에서 나온 일정
      </h2>
      <p className={plain.lead}>교수님 말씀에서 찾았어요. 날짜를 확인하고 넣어 주세요.</p>
      <ul className={plain.rows}>
        {items.map((item, index) => {
          const eventId = eventIds[index];
          return (
            <Notice
              key={eventId}
              item={item}
              eventId={eventId}
              courseId={courseId}
              added={added.includes(eventId)}
              onPlay={onPlay}
            />
          );
        })}
      </ul>
    </section>
  );
}

function Notice({
  item,
  eventId,
  courseId,
  added,
  onPlay,
}: {
  item: LectureAnnouncement;
  eventId: string;
  courseId: string;
  added: boolean;
  onPlay: (time: number) => void;
}) {
  const dateId = useId();
  const [date, setDate] = useState(item.date);
  const [time, setTime] = useState(item.time ?? "");
  // Typing a year can pass through values such as 20261, which no date function accepts.
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved">(added ? "saved" : "idle");
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setState("saving");
    setError(null);
    try {
      const body = await fetch("/api/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          request_id: eventId,
          course_id: courseId,
          kind: item.kind,
          title: item.title,
          notes: [item.detail, `수업에서 들은 말: “${item.quote}”`].filter(Boolean).join("\n"),
          starts_at: kstDateKeyToIso(date, time || undefined),
          all_day: !time,
        }),
      }).then((r) => r.json());
      if (!body.ok) throw new Error(body.error);
      setState("saved");
      setOpen(false);
    } catch (e) {
      setState("idle");
      setError(clientErrorMessage(e, "캘린더에 넣지 못했어요. 다시 눌러 주세요."));
    }
  }

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-56">
          <h3 className={plain.name}>{item.title}</h3>
          <p className="mt-0.5 text-[16px] wght-560 text-fg">
            {validDate
              ? [dayLabel.format(new Date(kstDateKeyToIso(date))), time].filter(Boolean).join(" ")
              : "날짜는 정해지지 않았어요"}
          </p>
          {item.detail ? <p className={plain.sub}>{item.detail}</p> : null}
          <button
            type="button"
            onClick={() => onPlay(item.at)}
            aria-label={`${formatClock(item.at)}, ${item.quote}, 이 부분 보기`}
            className="mt-1 min-h-11 break-keep text-left text-[15px] leading-[22px] text-sub [overflow-wrap:anywhere]"
          >
            <span className="tabular-nums text-accent">{formatClock(item.at)}</span> “{item.quote}”
          </button>
        </div>
        {state === "saved" ? (
          <Link
            href={`/dashboard/calendar${validDate ? `?scale=day&date=${date}` : ""}`}
            className={plain.plainButton}
          >
            캘린더에서 보기
          </Link>
        ) : open ? null : (
          <button type="button" onClick={() => setOpen(true)} className={plain.button}>
            캘린더에 넣기
          </button>
        )}
      </div>
      {open && state !== "saved" ? (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 basis-44">
            <label htmlFor={dateId} className={form.hint}>
              날짜가 맞나요?
            </label>
            <input
              id={dateId}
              type="date"
              max="2100-12-31"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={`${form.field} mt-1.5`}
            />
          </div>
          <div className="basis-32">
            <label htmlFor={`${dateId}-time`} className={form.hint}>
              시각 (없어도 돼요)
            </label>
            <input
              id={`${dateId}-time`}
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className={`${form.field} mt-1.5`}
            />
          </div>
          <button
            type="button"
            onClick={save}
            disabled={!validDate || state === "saving"}
            className={`${form.go} min-w-[104px] flex-1 sm:flex-none`}
          >
            {state === "saving" ? "넣는 중" : "넣기"}
          </button>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className={plain.alert}>
          {error}
        </p>
      ) : null}
    </li>
  );
}
