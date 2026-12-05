import { courseScheduleBackground, hexTintDark } from "@/lib/course-palette";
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
  return `color-mix(in srgb, ${eventColorThemed(event, isDark)} ${strength}%, var(--color-bg))`;
}
