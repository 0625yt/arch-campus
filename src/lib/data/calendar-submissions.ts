import "server-only";
import type { CalendarSubmissionEvent } from "@/lib/academic-calendar-submission";
import { getAdminSupabase } from "@/lib/supabase/admin";

export interface PendingCalendarSubmission {
  id: string;
  school: string;
  year: number;
  kind: "url" | "file";
  sourceUrl: string | null;
  events: CalendarSubmissionEvent[];
  submitters: number;
  firstDate: string;
  lastDate: string;
}

/** Pending submissions with the same school, year and events are shown as one item. */
export async function listPendingCalendarSubmissions(): Promise<PendingCalendarSubmission[]> {
  const db = getAdminSupabase();
  const { data, error } = await db
    .from("university_calendar_submissions")
    .select("id, university_id, academic_year, source_kind, source_url, events")
    .eq("status", "pending")
    .order("created_at")
    .limit(200);
  if (error) throw error;
  if (data.length === 0) return [];
  const schools = await db
    .from("universities")
    .select("id, name, campus")
    .in("id", [...new Set(data.map((row) => row.university_id))]);
  if (schools.error) throw schools.error;
  const names = new Map(
    schools.data.map((s) => [s.id, [s.name, s.campus].filter(Boolean).join(" ")]),
  );

  const groups = new Map<string, PendingCalendarSubmission>();
  for (const row of data) {
    const key = JSON.stringify([row.university_id, row.academic_year, row.events]);
    const group = groups.get(key);
    if (group) {
      group.submitters += 1;
      // Approving the item that carries an address keeps that address as the source.
      if (!group.sourceUrl && row.source_url) {
        Object.assign(group, { id: row.id, kind: row.source_kind, sourceUrl: row.source_url });
      }
      continue;
    }
    const events = row.events as unknown as CalendarSubmissionEvent[];
    groups.set(key, {
      id: row.id,
      school: names.get(row.university_id) ?? row.university_id,
      year: row.academic_year,
      kind: row.source_kind,
      sourceUrl: row.source_url,
      events,
      submitters: 1,
      firstDate: events.map((e) => e.start).sort()[0],
      lastDate: events.map((e) => e.end).sort()[events.length - 1],
    });
  }
  return [...groups.values()];
}
