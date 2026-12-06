import {
  calendarEventBackground,
  calendarEventBorder,
  calendarEventInk,
} from "@/lib/calendar-event-style";
import type { EventView } from "@/lib/data/events";
import { formatEventCompact } from "@/lib/format-event";
import { type EventSpan, eventDateRange, shortDate } from "./time-grid";

export function EventSpanGrid({
  view,
  spans,
  dark,
  compact = false,
  className,
  selectedId,
  onSelect,
  onContext,
}: {
  view: "month" | "week";
  spans: EventSpan[];
  dark: boolean;
  /** Phone month: short 15px titled bars; tapping the day picks it instead of the bar. */
  compact?: boolean;
  className?: string;
  selectedId?: string;
  onSelect?: (event: EventView, rect: DOMRect) => void;
  onContext?: (event: EventView, position: { x: number; y: number }) => void;
}) {
  return (
    <div
      className={`pointer-events-none grid grid-cols-7 ${compact ? "auto-rows-[16px]" : "auto-rows-[24px]"} ${className ?? ""}`}
    >
      {spans.map(({ event, first, last, lane, continuesBefore, continuesAfter }) => {
        const { start, end } = eventDateRange(event);
        const title = formatEventCompact(event);
        const dates = start === end ? shortDate(start) : `${shortDate(start)}–${shortDate(end)}`;
        const label = `${title}, ${dates}${event.allDay ? " 종일" : ""}`;
        const left = view === "week" && continuesBefore;
        const right = view === "week" && continuesAfter;
        const backgroundColor = calendarEventBackground(
          event,
          dark,
          selectedId === event.id ? 29 : 18,
        );
        const borderColor = calendarEventBorder(event, dark);
        const color = calendarEventInk(event, dark);
        const clipPath =
          left || right
            ? `polygon(${left ? "0 50%, 6px 0" : "0 0"}, ${right ? "calc(100% - 6px) 0, 100% 50%, calc(100% - 6px) 100%" : "100% 0, 100% 100%"}, ${left ? "6px 100%" : "0 100%"})`
            : undefined;
        if (compact) {
          // Phone month: the bar carries a short title so the day reads without a tap.
          return (
            <button
              key={event.id}
              type="button"
              title={label}
              aria-label={label}
              tabIndex={-1}
              className="pointer-events-none mx-px block h-[15px] min-w-0 overflow-hidden whitespace-nowrap rounded-[3px] px-[3px] text-left text-[10px] leading-[15px] wght-500"
              style={{
                gridColumn: `${first + 1} / ${last + 2}`,
                gridRow: lane + 1,
                backgroundColor,
                color,
                letterSpacing: "-0.04em",
              }}
            >
              {event.title}
            </button>
          );
        }
        return (
          <button
            key={event.id}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={selectedId === undefined ? undefined : selectedId === event.id}
            onClick={(pointer) => onSelect?.(event, pointer.currentTarget.getBoundingClientRect())}
            onContextMenu={
              onContext && !event.academicSource
                ? (pointer) => {
                    pointer.preventDefault();
                    onContext(event, { x: pointer.clientX, y: pointer.clientY });
                  }
                : undefined
            }
            aria-description={
              left || right
                ? [left && "앞 주에서 이어지는 일정", right && "다음 주로 이어지는 일정"]
                    .filter(Boolean)
                    .join(" · ")
                : undefined
            }
            className={`pointer-events-auto relative isolate mx-px my-px flex min-w-0 items-center gap-0.5 overflow-hidden rounded-[4px] text-left text-[11px] wght-620 text-fg outline-offset-[-2px] hover:brightness-95 focus-visible:outline-2 focus-visible:outline-[var(--color-apple-action)] sm:text-xs ${left ? "pl-2" : "pl-1.5"} ${right ? "pr-2" : "pr-1"}`}
            style={{
              gridColumn: `${first + 1} / ${last + 2}`,
              gridRow: lane + 1,
              color,
              ...(clipPath
                ? {}
                : {
                    backgroundColor,
                    boxShadow:
                      selectedId === event.id
                        ? `inset 0 0 0 1.5px var(--color-accent)`
                        : `inset 0 0 0 1px ${borderColor}`,
                  }),
            }}
          >
            {clipPath && (
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0 -z-10 rounded-[4px]"
                style={{ backgroundColor, clipPath }}
              />
            )}
            <span className="min-w-0 flex-1 truncate">{title}</span>
          </button>
        );
      })}
    </div>
  );
}
