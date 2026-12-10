import { NextResponse } from "next/server";
import { inferAcademicTerm, type SemesterTerm } from "@/lib/academic";
import { tryGetOwnerId } from "@/lib/auth";
import { listUpcomingEvents } from "@/lib/data/events";
import { listReviewQueue } from "@/lib/data/reviews";
import { getAdminSupabase } from "@/lib/supabase/admin";
import {
  buildWidgetSnapshot,
  endOfKstDayIso,
  type WidgetCourseInput,
  widgetTermLabel,
} from "@/lib/widget-snapshot";

export const dynamic = "force-dynamic";

const HEADERS = { "cache-control": "private, no-store" };

/** Home-screen widget data for the native app. Contract: docs/MOBILE-APP.md. */
export async function GET() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) {
    return NextResponse.json({ error: "로그인이 필요해요" }, { status: 401, headers: HEADERS });
  }

  try {
    const now = new Date();
    const term = inferAcademicTerm(now);
    const [courses, events, queue] = await Promise.all([
      loadSemesterCourses(ownerId, term.year, term.term),
      listUpcomingEvents({ ownerId, limit: 100, strict: true, excludeClasses: true }),
      listReviewQueue(ownerId, { strict: true }),
    ]);
    const endOfToday = Date.parse(endOfKstDayIso(now));
    const reviewDue = queue.filter((item) => Date.parse(item.dueAt) < endOfToday).length;
    const snapshot = buildWidgetSnapshot({
      courses,
      events,
      reviewDue,
      now,
      termLabel: widgetTermLabel(term.year, term.term),
    });
    return NextResponse.json(snapshot, { headers: HEADERS });
  } catch {
    return NextResponse.json(
      { error: "위젯 데이터를 불러오지 못했어요" },
      { status: 503, headers: HEADERS },
    );
  }
}

async function loadSemesterCourses(
  ownerId: string,
  year: number,
  term: SemesterTerm,
): Promise<WidgetCourseInput[]> {
  const { data, error } = await getAdminSupabase()
    .from("courses")
    .select("id, name, professor, color, schedule, location, category")
    .eq("owner_id", ownerId)
    .eq("archived", false)
    .eq("category", "semester")
    .eq("semester_year", year)
    .eq("semester_term", term);
  if (error || !data) throw new Error("courses unavailable");
  return data.map((row) => ({
    id: row.id,
    name: row.name,
    professor: row.professor,
    color: row.color,
    schedule: Array.isArray(row.schedule)
      ? row.schedule.filter((slot): slot is string => typeof slot === "string")
      : null,
    location: row.location,
    category: "semester",
  }));
}
