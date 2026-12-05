import type { EventView } from "@/lib/data/events";

export const CALENDAR_LAYERS = [
  { id: "personal", label: "내 일정" },
  { id: "timetable", label: "시간표" },
  { id: "academic", label: "학사 일정" },
] as const;

export type CalendarLayer = (typeof CALENDAR_LAYERS)[number]["id"];

export function parseCalendarLayers(
  layers: string | null,
  oldView: string | null,
): CalendarLayer[] {
  if (layers === null)
    return oldView === "timetable" ? ["timetable"] : CALENDAR_LAYERS.map(({ id }) => id);
  const values = layers.split(",");
  return CALENDAR_LAYERS.filter(({ id }) => values.includes(id)).map(({ id }) => id);
}

export function calendarLayerOf(event: Pick<EventView, "kind" | "academicSource">): CalendarLayer {
  return event.academicSource ? "academic" : event.kind === "class" ? "timetable" : "personal";
}
