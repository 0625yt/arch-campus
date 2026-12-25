"use client";

import { CalendarPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { findAssignmentDeadline } from "@/lib/assignment-deadline";
import { assignmentResponse } from "@/lib/assignment-workspace-client";
import { clientErrorMessage } from "@/lib/client-error";
import { calendarDayHref } from "@/lib/format-event";
import { kstDateKeyToIso } from "@/lib/kst";

export function AssignmentDeadline({
  projectId,
  title,
  suggestion,
}: {
  projectId: string;
  title: string;
  suggestion: ReturnType<typeof findAssignmentDeadline>;
}) {
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [reminder, setReminder] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [calendarHref, setCalendarHref] = useState("");

  function openOptions() {
    setDate(suggestion?.date ?? "");
    setTime(suggestion?.time ?? "");
    setEditing(true);
  }

  async function save(day: string, hour: string) {
    if (busy || !day || !title.trim()) return;
    setBusy(true);
    setError("");
    try {
      const result = await assignmentResponse<{ event: { startsAt: string } }>(
        await fetch("/api/events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            request_id: projectId,
            assignment_project_id: projectId,
            kind: "assignment",
            title: `${title.trim().slice(0, 115)} 마감`,
            starts_at: kstDateKeyToIso(day, hour || "00:00"),
            all_day: !hour,
            reminder_minutes: hour && reminder ? Number(reminder) : null,
          }),
        }),
      );
      setCalendarHref(calendarDayHref(result.event.startsAt));
      setEditing(false);
    } catch (cause) {
      setError(clientErrorMessage(cause, "일정을 추가하지 못했어요."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      {calendarHref ? (
        <p className="text-sm">
          <Link
            href={calendarHref}
            className="inline-flex min-h-11 items-center text-accent hover:underline"
          >
            등록된 마감 일정 보기
          </Link>
        </p>
      ) : !editing ? (
        <div className="flex flex-wrap items-center gap-x-3">
          <button
            type="button"
            disabled={!title.trim() || busy}
            onClick={() => {
              if (suggestion?.date && suggestion.time) void save(suggestion.date, suggestion.time);
              else openOptions();
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 text-sm wght-620 text-accent hover:bg-surface disabled:opacity-50"
          >
            <CalendarPlus size={16} aria-hidden />
            마감 일정 추가
          </button>
          {suggestion?.date && (
            <button
              type="button"
              aria-label="마감 날짜·알림 수정"
              onClick={openOptions}
              disabled={busy}
              className="min-h-11 text-sm text-fg-muted hover:underline"
            >
              {suggestion.date} {suggestion.time} · 수정
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-lg border border-line bg-surface p-3">
          {suggestion?.source && (
            <p className="break-words text-sm text-fg-muted">{suggestion.source}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <label className="grid gap-1 text-sm">
              마감일
              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="min-h-11 min-w-0 rounded-lg border border-line bg-bg px-2"
              />
            </label>
            <label className="grid gap-1 text-sm">
              시간 (선택)
              <input
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value)}
                className="min-h-11 min-w-0 rounded-lg border border-line bg-bg px-2"
              />
            </label>
            {time && (
              <label className="grid gap-1 text-sm">
                알림
                <select
                  value={reminder}
                  onChange={(event) => setReminder(event.target.value)}
                  className="min-h-11 rounded-lg border border-line bg-bg px-2"
                >
                  <option value="">없음</option>
                  <option value="60">1시간 전</option>
                  <option value="1440">1일 전</option>
                </select>
              </label>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void save(date, time)}
              disabled={busy || !date}
              className="min-h-11 rounded-full bg-action px-3 text-sm wght-620 text-on-action disabled:opacity-50"
            >
              캘린더에 추가
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={busy}
              className="min-h-11 rounded-lg px-3 text-sm hover:bg-surface-strong"
            >
              취소
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-urgent-strong">
          {error}
        </p>
      )}
    </div>
  );
}
