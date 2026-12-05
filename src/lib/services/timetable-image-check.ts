import { z } from "zod";
import type { TimetableOutputT } from "@/lib/schemas";

const weekday = z.enum(["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]);
export const MeetingCheck = z.object({
  slots: z
    .array(
      z
        .object({
          weekday,
          startPeriod: z.number().int().min(0).max(30),
          endPeriod: z.number().int().min(0).max(30),
          location: z.string().max(120).nullable(),
        })
        .refine((slot) => slot.endPeriod >= slot.startPeriod),
    )
    .min(1)
    .max(14),
});

export function roomAuditTarget(output: TimetableOutputT) {
  return output.courses.find(
    (course) => new Set(course.slots.map((slot) => slot.location?.trim()).filter(Boolean)).size > 1,
  );
}

/** A dense grid can make a neighboring weekday look like the same-day next room. */
export function hasSameDayRoomAmbiguity(course: NonNullable<ReturnType<typeof roomAuditTarget>>) {
  const byDay = new Map<string, Set<string>>();
  for (const slot of course.slots) {
    const room = slot.location?.trim();
    if (!room) continue;
    const rooms = byDay.get(slot.weekday) ?? new Set<string>();
    rooms.add(room);
    byDay.set(slot.weekday, rooms);
  }
  return [...byDay.values()].some((rooms) => rooms.size > 1);
}

/** Accept a re-read only if the same room-bearing meetings were found. */
export function applyMeetingCheck(
  course: NonNullable<ReturnType<typeof roomAuditTarget>>,
  audit: z.infer<typeof MeetingCheck>,
) {
  if (course.slots.length !== audit.slots.length) return false;
  const roomKey = (text: string | null | undefined) =>
    (text ?? "").normalize("NFKC").replace(/[^\p{L}\p{N}]/gu, "");
  const previousRooms = course.slots.map((slot) => roomKey(slot.location)).sort();
  const rooms = audit.slots.map((slot) => roomKey(slot.location)).sort();
  if (rooms.some((room, index) => !room || room !== previousRooms[index])) return false;
  if (
    new Set(audit.slots.map((slot) => `${slot.weekday}:${slot.startPeriod}:${slot.endPeriod}`))
      .size !== audit.slots.length
  )
    return false;
  course.slots = audit.slots.map((slot) => ({ ...slot, startTime: "", endTime: "" }));
  return true;
}
