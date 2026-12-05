"use client";

import { useEffect, useState } from "react";
import { buildRepeatOccurrences, type CalendarRepeatFrequency } from "@/lib/calendar-repetition";
import type { EventView } from "@/lib/data/events";
import { formatEventHeading } from "@/lib/format-event";
import { kstDateKey, kstDateKeyToIso, kstTimeLabel } from "@/lib/kst";

const QUERY_WINDOW = 370 * 86_400_000;
const LOCAL_TIME = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/;

function localTime(value: string) {
  const match = LOCAL_TIME.exec(value);
  return match ? kstDateKeyToIso(match[1], match[2]) : null;
}

export function EventConflictNotice({
  start,
  end,
  ignoreId,
  frequency,
  until,
}: {
  start: string;
  end: string;
  ignoreId?: string;
  frequency?: CalendarRepeatFrequency;
  until?: string;
}) {
  const [result, setResult] = useState<{ key: string; items: EventView[] } | null>(null);
  const key = [start, end, ignoreId, frequency, until].join("|");
  useEffect(() => {
    const startsAt = localTime(start);
    const endsAt = end ? localTime(end) : null;
    if (!startsAt || (end && !endsAt) || (endsAt && endsAt <= startsAt)) return;
    const repeat =
      frequency && until ? buildRepeatOccurrences({ startsAt, endsAt, frequency, until }) : null;
    if (repeat?.error) return;
    const occurrences = repeat?.dates ?? [{ startsAt, endsAt }];
    const slots = occurrences.map((entry) => {
      const from = Date.parse(entry.startsAt);
      return { from, to: entry.endsAt ? Date.parse(entry.endsAt) : from + 60_000 };
    });
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const first = slots[0].from;
        const last = slots[slots.length - 1].to;
        if (last - first > 400 * 86_400_000) return;
        const calls: Promise<EventView[]>[] = [];
        for (let from = first; from < last; from += QUERY_WINDOW) {
          const query = new URLSearchParams({
            from: new Date(from).toISOString(),
            to: new Date(Math.min(from + QUERY_WINDOW, last)).toISOString(),
          });
          calls.push(
            fetch(`/api/events?${query}`, { signal: controller.signal }).then(async (response) => {
              if (!response.ok) throw new Error("range lookup failed");
              const body = (await response.json()) as { events: EventView[] };
              return body.events;
            }),
          );
        }
        const events = new Map((await Promise.all(calls)).flat().map((event) => [event.id, event]));
        const items = [...events.values()].filter((event) => {
          if (event.id === ignoreId || event.allDay || event.academicSource) return false;
          const from = Date.parse(event.startsAt);
          const to = event.endsAt ? Date.parse(event.endsAt) : from + 1;
          return slots.some((slot) => from < slot.to && to > slot.from);
        });
        if (!controller.signal.aborted) setResult({ key, items });
      } catch {
        // A calendar lookup may fail independently of saving this event.
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [start, end, ignoreId, frequency, until, key]);

  const items = result?.key === key ? result.items : [];
  if (!items.length) return null;
  return (
    <div
      role="status"
      className="space-y-1 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-fg"
    >
      <p className="wght-620">겹치는 일정 {items.length}개</p>
      <ul>
        {items.slice(0, 3).map((event) => (
          <li key={event.id} className="break-words">
            <span className="tabular-nums text-fg-muted">
              {kstDateKey(event.startsAt)} {kstTimeLabel(event.startsAt)}
            </span>
            {" · "}
            {formatEventHeading(event)}
          </li>
        ))}
      </ul>
      <p className="text-fg-muted">시간을 바꾸거나 그대로 저장할 수 있어요.</p>
    </div>
  );
}
