"use client";

import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Modal } from "@/components/modal";
import type { EventView } from "@/lib/data/events";
import { formatEventHeading } from "@/lib/format-event";
import { kstDateKey, kstTimeLabel } from "@/lib/kst";

export function CalendarSearchDialog({
  onClose,
  onSelect,
}: {
  onClose: () => void;
  onSelect: (event: EventView, anchor: DOMRect) => void;
}) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ events: EventView[]; more: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const search = query.trim();

  useEffect(() => {
    if (!search) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/events/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: search }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("search failed");
        const value = await response.json();
        if (!controller.signal.aborted) setResult(value);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search]);

  return (
    <Modal open title="저장한 일정 검색" size="md" onClose={onClose}>
      <div className="space-y-3 p-5">
        <label className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 focus-within:border-[var(--color-apple-action)]">
          <Search size={16} aria-hidden className="shrink-0 text-fg-muted" />
          <input
            type="search"
            aria-label="저장한 일정 검색어"
            className="min-h-11 min-w-0 flex-1 bg-transparent text-sm text-fg outline-none"
            placeholder="제목, 과목, 장소"
            value={query}
            maxLength={100}
            onChange={(event) => {
              const next = event.currentTarget.value;
              if (next.trim() !== search) {
                setResult(null);
                setFailed(false);
              }
              setQuery(next);
            }}
          />
        </label>
        {!search && (
          <p className="text-sm text-fg-muted">지난 일정과 앞으로의 일정을 찾을 수 있어요.</p>
        )}
        {search && (failed || !result || result.events.length === 0) && (
          <p className="text-sm text-fg-muted" role="status">
            {failed
              ? "일정을 불러오지 못했어요. 검색어를 다시 입력해 주세요."
              : !result
                ? "검색 중…"
                : "검색 결과가 없어요."}
          </p>
        )}
        {result && result.events.length > 0 && (
          <ul className="max-h-[50dvh] divide-y divide-line overflow-y-auto">
            {result.events.map((event) => (
              <li key={event.id}>
                <button
                  type="button"
                  onClick={(pointer) =>
                    onSelect(event, pointer.currentTarget.getBoundingClientRect())
                  }
                  className="flex min-h-11 w-full min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md px-2 py-2 text-left hover:bg-surface-strong focus-visible:outline-2"
                >
                  <span className="min-w-0 break-words text-sm wght-620 text-fg">
                    {formatEventHeading(event)}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-fg-muted">
                    {kstDateKey(event.startsAt)} ·{" "}
                    {event.allDay ? "종일" : kstTimeLabel(event.startsAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {result?.more && (
          <p className="text-xs text-fg-muted">
            50개를 표시했어요. 제목이나 장소를 더 입력해 범위를 좁혀 보세요.
          </p>
        )}
      </div>
    </Modal>
  );
}
