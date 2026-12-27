import type { CSSProperties } from "react";
import { ARCH_TONES, archHex } from "@/lib/course-arch";
import { hexTintDark } from "@/lib/course-palette";
import type { EventView } from "@/lib/data/events";

export const ACADEMIC_EVENT_COLOR = "#64748b";
export const ACADEMIC_EVENT_BACKGROUND = "color-mix(in srgb, #64748b 19%, var(--color-bg))";

export const KIND_FALLBACK_COLOR: Record<EventView["kind"], string> = {
  exam: ARCH_TONES.red,
  assignment: ARCH_TONES.orange,
  presentation: ARCH_TONES.blue,
  class: ARCH_TONES.green,
  etc: ARCH_TONES.purple,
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

/**
 * Fills are the same flat stones as the timetable (class-block.module.css): the event keeps its
 * hue, and lightness is fixed so every colour carries the same text. `min(c, …)` keeps greys grey.
 */
const tint = (hex: string, lightness: number, chroma: number) =>
  `oklch(from ${hex} ${lightness} min(c, ${chroma}) h)`;

/** `strength` 0 is no fill, up to 25 a quiet one, above that the full stone. */
export function calendarEventBackground(event: EventView, isDark: boolean, strength: number) {
  if (event.academicSource) return ACADEMIC_EVENT_BACKGROUND;
  if (!strength) return "transparent";
  const hex = toneHex(event);
  if (isDark) return tint(hex, strength > 25 ? 0.46 : 0.38, strength > 25 ? 0.115 : 0.09);
  return tint(hex, strength > 25 ? 0.81 : 0.87, strength > 25 ? 0.12 : 0.085);
}

/** The hex that drives an event's tone (the arch colour for course events). */
function toneHex(event: EventView): string {
  if (event.academicSource) return ACADEMIC_EVENT_COLOR;
  if (event.courseName && (event.kind === "class" || !event.color))
    return archHex(event.courseName, event.courseColor);
  return eventColor(event);
}

/** Timed event block on the week and day grid. */
export function calendarEventSurface(event: EventView, isDark: boolean): CSSProperties {
  return {
    backgroundColor: calendarEventBackground(event, isDark, 28),
    color: calendarEventInk(event, isDark),
  };
}

/** Text on any of the fills above. */
export function calendarEventInk(event: EventView, isDark: boolean): string {
  return isDark ? tint(toneHex(event), 0.97, 0.02) : tint(toneHex(event), 0.27, 0.07);
}
