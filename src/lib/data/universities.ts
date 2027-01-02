import "server-only";
import {
  type CalendarSubmissionEvent,
  submissionAcademicYear,
} from "@/lib/academic-calendar-submission";
import type { EventView } from "@/lib/data/events";
import { kstDateKey, kstDateKeyToIso } from "@/lib/kst";
import { logServerError } from "@/lib/server-log";
import { getAdminSupabase } from "@/lib/supabase/admin";

const SCHOOL_COLUMNS = "id, name, region, campus";

export async function searchUniversities(text: string) {
  const query = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "")
    .slice(0, 40);
  if (query.length < 2) return [];
  const { data, error } = await getAdminSupabase()
    .from("universities")
    .select(SCHOOL_COLUMNS)
    .ilike("search_key", `%${query}%`)
    .order("name")
    .order("region")
    .limit(15);
  if (error) throw error;
  return data;
}

export async function getUniversity(id: string) {
  const { data, error } = await getAdminSupabase()
    .from("universities")
    .select(`${SCHOOL_COLUMNS},homepage`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function setProfileUniversity(ownerId: string, schoolId: string) {
  const school = await getUniversity(schoolId);
  if (!school) return false;
  const { error } = await getAdminSupabase()
    .from("profiles")
    .update({ university: school.name, university_id: school.id })
    .eq("id", ownerId);
  if (error) throw error;
  return true;
}

export async function findProfileSchool(ownerId: string) {
  const db = getAdminSupabase();
  const result = await db
    .from("profiles")
    .select("university_id, university")
    .eq("id", ownerId)
    .maybeSingle();
  if (result.error) throw result.error;
  const profile = result.data;
  let school = profile?.university_id ? await getUniversity(profile.university_id) : null;

  if (!school && profile?.university) {
    const exact = await db
      .from("universities")
      .select(`${SCHOOL_COLUMNS},homepage`)
      .eq("name", profile.university.trim())
      .limit(2);
    if (exact.error) throw exact.error;
    if (exact.data.length === 1) school = exact.data[0];
  }
  return school;
}

/** The student's own unreviewed events. A failure here must not hide the shared calendar. */
async function loadOwnSubmissions(ownerId: string, schoolId: string) {
  try {
    const { data, error } = await getAdminSupabase()
      .from("university_calendar_submissions")
      .select("id, academic_year, source_url, events")
      .eq("submitted_by", ownerId)
      .eq("university_id", schoolId)
      .eq("status", "pending");
    if (error) throw error;
    return data.map((row) => ({
      ...row,
      events: row.events as unknown as CalendarSubmissionEvent[],
    }));
  } catch (error) {
    logServerError("[universities] own submissions unavailable", error);
    return [];
  }
}

function academicEvent(
  id: string,
  academicSource: NonNullable<EventView["academicSource"]>,
  title: string,
  startsOn: string,
  endsOn: string,
): EventView {
  return {
    id,
    academicSource,
    courseId: null,
    courseName: null,
    courseColor: null,
    courseTermStart: null,
    courseTermEnd: null,
    kind: "etc",
    title,
    notes: null,
    startsAt: kstDateKeyToIso(startsOn),
    endsAt: kstDateKeyToIso(endsOn),
    allDay: true,
    weightPercent: null,
    confidence: null,
    confirmed: true,
    sourceMaterialId: null,
    sourceMaterialTitle: null,
    sourceMaterialType: null,
    color: null,
    location: null,
    recurrenceRule: null,
    reminderMinutes: null,
  };
}

export async function loadUniversityCalendar(ownerId: string, fromIso: string, toIso: string) {
  const db = getAdminSupabase();
  const school = await findProfileSchool(ownerId);

  if (!school) {
    return {
      school: null,
      years: [],
      events: [],
      sourceUrl: null,
      checkedAt: null,
      submission: null,
    };
  }
  const [own, feeds, range] = await Promise.all([
    loadOwnSubmissions(ownerId, school.id),
    db
      .from("university_calendar_feeds")
      .select("academic_year, source_url, checked_at")
      .eq("university_id", school.id)
      .order("academic_year", { ascending: false }),
    db
      .from("university_academic_events")
      .select("id, academic_year, starts_on, ends_on, title")
      .eq("university_id", school.id)
      .lt("starts_on", kstDateKey(toIso))
      .gte("ends_on", kstDateKey(fromIso))
      .order("starts_on")
      .order("title"),
  ]);
  if (feeds.error || range.error) throw feeds.error ?? range.error;
  const sources = new Map(feeds.data.map((feed) => [feed.academic_year, feed.source_url]));
  const schoolName = school.name;
  const year = submissionAcademicYear();
  // Feeds of adjacent school years overlap (e.g. Jan–Feb); keep one copy, newest year first.
  const seen = new Set<string>();
  const entries = [...range.data]
    .sort((a, b) => b.academic_year - a.academic_year)
    .filter((entry) => {
      const key = `${entry.starts_on}|${entry.ends_on}|${entry.title}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.starts_on.localeCompare(b.starts_on) || a.title.localeCompare(b.title));
  const events: EventView[] = entries.flatMap((entry) => {
    const url = sources.get(entry.academic_year);
    if (!url) return [];
    return [
      academicEvent(
        `academic-${entry.id}`,
        { school: schoolName, url },
        entry.title,
        entry.starts_on,
        entry.ends_on,
      ),
    ];
  });
  const from = kstDateKey(fromIso);
  const to = kstDateKey(toIso);
  for (const row of own) {
    if (sources.has(row.academic_year)) continue;
    row.events.forEach((entry, index) => {
      if (entry.start >= to || entry.end < from) return;
      events.push(
        academicEvent(
          `academic-pending-${row.id}-${index}`,
          { school: schoolName, url: row.source_url },
          `[확인 전] ${entry.title}`,
          entry.start,
          entry.end,
        ),
      );
    });
  }
  const latest = feeds.data[0];
  const homepage =
    school.homepage && /^https?:\/\//i.test(school.homepage) ? school.homepage : null;
  return {
    school,
    years: [...sources.keys()],
    events,
    sourceUrl: latest?.source_url ?? homepage,
    checkedAt: latest?.checked_at ?? null,
    // Null when the shared calendar already covers the year students are asked about.
    submission: sources.has(year)
      ? null
      : { year, events: own.find((row) => row.academic_year === year)?.events ?? [] },
  };
}
