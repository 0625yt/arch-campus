import type { CSSProperties } from "react";
import {
  courseHex,
  courseScheduleBackground,
  hexPastel,
  hexPastelBorder,
  hexPastelInk,
  hexTintDark,
} from "@/lib/course-palette";
import type { EventView } from "@/lib/data/events";

export const ACADEMIC_EVENT_COLOR = "#64748b";
export const ACADEMIC_EVENT_BACKGROUND = "color-mix(in srgb, #64748b 19%, var(--color-bg))";

export const KIND_FALLBACK_COLOR: Record<EventView["kind"], string> = {
  exam: "#e0445e",
  assignment: "#cca06b",
  presentation: "#7aa6d6",
  class: "#7fb38c",
  etc: "#a08bc4",
};

export function eventColor(event: EventView): string {
  if (event.academicSource) return ACADEMIC_EVENT_COLOR;
  const customColor = event.kind === "class" && event.courseName ? null : event.color;
  return customColor ?? event.courseColor ?? KIND_FALLBACK_COLOR[event.kind];
}

export function eventColorThemed(event: EventView, isDark: boolean): string {
  const color = eventColor(event);
  return isDark ? hexTintDark(color, false) : color;
}

export function calendarEventBackground(
  event: EventView,
  isDark: boolean,
  fallbackOpacity: number,
) {
  if (event.academicSource) return ACADEMIC_EVENT_BACKGROUND;
  if (event.courseName && (event.kind === "class" || !event.color))
    return courseScheduleBackground(event.courseName, event.courseColor, isDark);
  const strength = event.color ? Math.max(17, fallbackOpacity) : fallbackOpacity;
  if (!strength) return "transparent";
  if (!isDark) return hexPastel(eventColor(event), strength < 15 ? 96 : strength >= 25 ? 89 : 93);
  return `color-mix(in srgb, ${eventColorThemed(event, isDark)} ${strength}%, var(--color-bg))`;
}

/** The hex that drives an event's tone (course color for course events). */
function toneHex(event: EventView): string {
  if (event.academicSource) return ACADEMIC_EVENT_COLOR;
  if (event.courseName && (event.kind === "class" || !event.color))
    return courseHex(event.courseName, event.courseColor);
  return eventColor(event);
}

/**
 * Timed event block on the week/day grid — pastel glass surface.
 * Light: hue-harmonized pastel, left→right highlight wash, hairline border and a
 * soft top highlight (no one-sided color bar). Dark keeps the tonal surface.
 */
export function calendarEventSurface(event: EventView, isDark: boolean): CSSProperties {
  const backgroundColor = calendarEventBackground(event, isDark, 28);
  if (isDark) {
    const accent = eventColorThemed(event, true);
    return {
      backgroundColor,
      boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${accent} 28%, transparent), inset 0 1px 0 rgb(255 255 255 / 0.06)`,
      color: "var(--color-apple-ink)",
    };
  }
  const hex = toneHex(event);
  return {
    backgroundColor,
    backgroundImage:
      "linear-gradient(105deg, rgb(255 255 255 / 0) 0%, rgb(255 255 255 / 0.55) 100%)",
    boxShadow: `inset 0 0 0 1px ${hexPastelBorder(hex)}, inset 0 1px 0 rgb(255 255 255 / 0.7), 0 1px 2px -1px rgb(20 20 30 / 0.08)`,
    color: hexPastelInk(hex),
  };
}

/** Hairline border color for compact chips (month spans). */
export function calendarEventBorder(event: EventView, isDark: boolean): string {
  if (isDark) return `color-mix(in srgb, ${eventColorThemed(event, true)} 45%, transparent)`;
  return hexPastelBorder(toneHex(event));
}

/** Text ink for pastel chips (light) — falls back to the app ink in dark mode. */
export function calendarEventInk(event: EventView, isDark: boolean): string {
  return isDark ? "var(--color-apple-ink)" : hexPastelInk(toneHex(event));
}
