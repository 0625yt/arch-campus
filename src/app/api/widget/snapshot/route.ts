import { NextResponse } from "next/server";
import { inferAcademicTerm, type SemesterTerm } from "@/lib/academic";
import { tryGetOwnerId } from "@/lib/auth";
import type { DailyReviewBlock } from "@/lib/daily-review";
import { loadDailyReview } from "@/lib/data/daily-review";
import { listUpcomingEvents } from "@/lib/data/events";
import { getQuizForSolving } from "@/lib/data/quizzes";
import { getAdminSupabase } from "@/lib/supabase/admin";
import {
  buildWidgetSnapshot,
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
    const [courses, events, review] = await Promise.all([
      loadSemesterCourses(ownerId, term.year, term.term),
      listUpcomingEvents({ ownerId, limit: 100, excludeClasses: true }),
      // Same queue as the "오늘 복습" page, so the widget count matches what the page asks.
      loadDailyReview(ownerId, { strict: true, now }),
    ]);
    const reviewQuestion = await firstReviewQuestion(ownerId, review.blocks);
    const snapshot = buildWidgetSnapshot({
      courses,
      events,
      reviewDue: review.total,
      reviewQuestion,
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

/** Maximum quizzes read to find a question to show; a deleted quiz is skipped. */
const QUESTION_LOOKUPS = 3;

/**
 * The question the review page would ask first: question text and topic only. A failure here
 * leaves the question out rather than failing the whole widget.
 */
async function firstReviewQuestion(
  ownerId: string,
  blocks: DailyReviewBlock[],
): Promise<{ topic: string; stem: string } | null> {
  for (const block of blocks.slice(0, QUESTION_LOOKUPS)) {
    try {
      const quiz = await getQuizForSolving({
        ownerId,
        quizId: block.quizId,
        onlyQuestionIds: block.questionIds,
      });
      const question = quiz?.questions[0];
      if (question) return { topic: question.topic, stem: question.stem };
    } catch {
      return null;
    }
  }
  return null;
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
