import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { collectExportRows } from "@/lib/export-rows";
import { createIcalendar } from "@/lib/ical";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const CALENDAR_HEADERS = {
  "content-type": "text/calendar; charset=utf-8",
  "cache-control": "private, no-store",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow",
};

export function newCalendarToken() {
  return randomBytes(32).toString("base64url");
}

export function hashCalendarToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function exportCalendar(ownerId: string, subscription = false) {
  const admin = getAdminSupabase();
  const rows = await collectExportRows((from, to) => {
    const query = admin
      .from("events")
      .select(
        "id, title, notes, starts_at, ends_at, all_day, location, recurrence_rule, reminder_minutes, updated_at",
      )
      .eq("owner_id", ownerId);
    if (subscription) query.eq("confirmed", true);
    return query.order("starts_at").order("id").range(from, to);
  });

  return createIcalendar(
    rows.map((event) => ({
      id: event.id,
      title: event.title,
      notes: subscription ? null : event.notes,
      startsAt: event.starts_at,
      endsAt: event.ends_at,
      allDay: event.all_day,
      location: subscription ? null : event.location,
      recurrenceRule: event.recurrence_rule,
      reminderMinutes: subscription ? null : event.reminder_minutes,
      updatedAt: event.updated_at,
    })),
  );
}
