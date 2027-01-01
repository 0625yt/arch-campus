import "server-only";
import { weekRange } from "@/app/dashboard/day-arch-model";
import { buildDailyReview, pickTodaysCards } from "@/lib/daily-review";
import {
  calendarDayHref,
  formatEventHeading,
  isStudyEvent,
  studyAction,
  studyTargetTime,
} from "@/lib/format-event";
import { dateKeyToDayNumber, kstDateKey, kstParts, kstTimeLabel } from "@/lib/kst";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";
import { listWrongItems } from "./attempts";
import { type EventView, listEventsBetween, listUpcomingEvents } from "./events";
import { listReviewQueue } from "./reviews";
import { type LoopItem, listLoopItems } from "./wrong-loop";

type MaterialType = Database["public"]["Tables"]["materials"]["Row"]["type"];

export type RiskLevel = "safe" | "watch" | "danger";
export type SignalTone = "urgent" | "warn" | "calm";

export interface SafetySignal {
  id: string;
  tone: SignalTone;
  label: string;
  title: string;
  reason: string;
  evidence: string;
  href: string;
  cta: string;
}

/** What the 오늘 page shows: only the queries it needs. */
export async function getTodayPriorities(ownerId: string) {
  const now = new Date();
  const [upcoming, reviewQueue, material, loopDue] = await Promise.all([
    listUpcomingEvents({ ownerId, limit: 80 }),
    listReviewQueue(ownerId),
    latestMaterialWithoutSummary(ownerId),
    listLoopItems(ownerId).catch(() => []),
  ]);
  const today = pickTodaysCards(loopDue, reviewQueue, new Map(), now.getTime());
  const dueReview = today.cards.filter((item) => Date.parse(item.dueAt) <= now.getTime());
  return {
    events: upcoming.slice(0, 6),
    signals: buildSignals({ upcoming, material, dueReview, loopDue, now }),
    now,
  };
}

/** The same, plus the events the home arches and deadline card draw. */
export async function getTodayOverview(ownerId: string) {
  const [priorities, homeEvents, week] = await Promise.all([
    getTodayPriorities(ownerId),
    listUpcomingEvents({ ownerId, limit: 80, excludeClasses: true }),
    listEventsBetween({ ownerId, ...weekRange(new Date()) }).catch(() => null),
  ]);
  return {
    ...priorities,
    // The home day flow and deadline card filter and limit these themselves.
    homeEvents,
    // The arches also show what is already over this week.
    weekEvents: week?.filter((event) => event.kind !== "class") ?? homeEvents,
  };
}

export async function getCourseSafetyDetail(
  ownerId: string,
  courseId: string,
  materials: {
    id: string;
    title: string;
    type: MaterialType;
    uploadedAt: string;
    hasSummary: boolean;
  }[],
) {
  const [upcoming, deadlines, wrongItems] = await Promise.all([
    listUpcomingEvents({ ownerId, limit: 80 }),
    listUpcomingEvents({ ownerId, limit: 80, excludeClasses: true }),
    listWrongItems({ ownerId, sinceDays: 21, limit: 300 }),
  ]);
  const now = new Date();
  const courseEvents = upcoming.filter((event) => event.courseId === courseId);
  const courseWrong = wrongItems.filter((item) => item.courseId === courseId);
  const unreadMaterials = materials.filter(
    (material) => material.type !== "exam" && material.type !== "syllabus" && !material.hasSummary,
  );
  const nextCritical = (deadlines
    .filter((event) => event.courseId === courseId && hasUpcomingDeadline(event, now))
    .sort(byDeadline)[0] ?? null) as EventView | null;
  const unconfirmedEvents = courseEvents.filter(needsConfirmation);

  let score = 0;
  const reasons: string[] = [];
  if (nextCritical) {
    const d = daysUntil(nextCritical, now);
    if (d <= 1) score += 42;
    else if (d <= 3) score += 28;
    else if (d <= 7) score += 18;
    else if (d <= 14) score += 10;
    reasons.push(`${formatDday(d)}, ${formatWhen(nextCritical)}`);
  }
  if (unreadMaterials.length > 0) {
    score += Math.min(30, unreadMaterials.length * 7);
    reasons.push(`아직 정리 안 된 자료 ${unreadMaterials.length}개`);
  }
  if (courseWrong.length > 0) {
    score += Math.min(30, courseWrong.length * 5);
    reasons.push(`최근 오답 ${courseWrong.length}개`);
  }
  if (unconfirmedEvents.length > 0) {
    score += Math.min(18, unconfirmedEvents.length * 6);
    reasons.push(`확인 필요한 일정 ${unconfirmedEvents.length}개`);
  }

  return {
    risk: score >= 45 ? ("danger" as const) : score >= 15 ? ("watch" as const) : ("safe" as const),
    score,
    reasons: reasons.length > 0 ? reasons.slice(0, 4) : ["현재 크게 막힌 신호는 없어요"],
    nextCritical,
    unreadCount: unreadMaterials.length,
    unreadMaterials: unreadMaterials.slice(0, 4),
    wrongCount: courseWrong.length,
    unconfirmedCount: unconfirmedEvents.length,
  };
}

async function latestMaterialWithoutSummary(ownerId: string) {
  const { data, error } = await getAdminSupabase()
    .from("materials")
    .select("id, title, course_id")
    .eq("owner_id", ownerId)
    .not("type", "in", "(syllabus,exam)")
    .is("summary_payload", null)
    .order("uploaded_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error("자료를 불러오지 못했어요.", { cause: error });
  return data;
}

function buildSignals({
  upcoming,
  material,
  dueReview,
  loopDue = [],
  now,
}: {
  upcoming: EventView[];
  material: Awaited<ReturnType<typeof latestMaterialWithoutSummary>>;
  dueReview: Awaited<ReturnType<typeof listReviewQueue>>;
  /** Wrong-answer loop items; the due ones join the due cards in one "오늘 복습". */
  loopDue?: LoopItem[];
  now: Date;
}): SafetySignal[] {
  const signals: SafetySignal[] = [];
  const critical = upcoming
    .filter((event) => hasUpcomingDeadline(event, now) && !needsConfirmation(event))
    .sort(byDeadline);

  for (const event of critical.slice(0, 6)) {
    const d = daysUntil(event, now);
    if (d > 7) continue;
    const isDueSoon = d <= 1;
    const action = studyAction(event);
    signals.push({
      id: `due:${event.id}`,
      tone: isDueSoon ? "urgent" : "warn",
      label:
        event.kind === "exam"
          ? "시험 준비"
          : event.kind === "assignment"
            ? "과제 마감"
            : "발표 준비",
      title: formatEventHeading(event),
      reason: `${formatDday(d)}, ${formatWhen(event)}`,
      evidence: event.notes?.trim() ?? "",
      href: action?.href ?? calendarDayHref(studyTargetTime(event)),
      cta: action?.label ?? "일정 확인",
    });
  }

  const unconfirmed = upcoming.find(needsConfirmation);
  if (unconfirmed) {
    signals.push({
      id: `confirm:${unconfirmed.id}`,
      tone: "warn",
      label: "확인 필요",
      title: formatEventHeading(unconfirmed),
      reason: unconfirmed.sourceMaterialTitle
        ? `${unconfirmed.sourceMaterialTitle}에서 찾은 일정`
        : "자료에서 찾은 일정",
      evidence:
        unconfirmed.confidence == null
          ? "근거를 확인하고 저장 상태를 봐야 해요"
          : `확신도 ${Math.round(unconfirmed.confidence * 100)}%`,
      href: calendarDayHref(unconfirmed.startsAt),
      cta: "일정 확인",
    });
  }

  if (material) {
    signals.push({
      id: `material:${material.id}`,
      tone: "calm",
      label: "자료 정리",
      title: material.title,
      reason: "이 자료에 저장된 요약이 아직 없어요",
      evidence: "",
      href: material.course_id
        ? `/dashboard/study/${material.course_id}/${material.id}`
        : `/dashboard/study/unassigned/${material.id}`,
      cta: "자료 정리",
    });
  }

  const daily = buildDailyReview(loopDue, dueReview, new Map(), now.getTime());
  if (daily.total > 0) {
    const missed = daily.blocks.some((block) => block.kind !== "memory") || daily.waitingTwins > 0;
    signals.push({
      id: "daily-review",
      tone: "warn",
      label: "오늘 복습",
      title: `오늘 복습 ${daily.total}문제`,
      reason: missed
        ? "틀린 문제와 잊을 때가 된 문제를 한 번에 풀어요"
        : "잊을 때가 된 문제를 다시 풀어요",
      evidence: "",
      href: "/dashboard/review/today",
      cta: "복습 시작",
    });
  }

  return signals.sort((a, b) => toneRank(b.tone) - toneRank(a.tone)).slice(0, 3);
}

function hasUpcomingDeadline(event: EventView, now: Date) {
  if (!isStudyEvent(event)) return false;
  const target = studyTargetTime(event);
  return event.allDay ? kstDateKey(target) >= kstDateKey(now) : Date.parse(target) >= now.getTime();
}

function needsConfirmation(event: EventView): boolean {
  return !!event.sourceMaterialId && !event.confirmed;
}

function daysUntil(event: EventView, now: Date) {
  return (
    dateKeyToDayNumber(kstDateKey(studyTargetTime(event))) - dateKeyToDayNumber(kstDateKey(now))
  );
}

function byDeadline(a: EventView, b: EventView): number {
  return Date.parse(studyTargetTime(a)) - Date.parse(studyTargetTime(b));
}

function formatDday(days: number): string {
  return days === 0 ? "오늘" : `D-${days}`;
}

function formatWhen(event: EventView): string {
  const target = studyTargetTime(event);
  const { month, day } = kstParts(target);
  return `${month}월 ${day}일${event.allDay ? "" : ` ${kstTimeLabel(target)}`}`;
}

function toneRank(tone: SignalTone): number {
  if (tone === "urgent") return 3;
  if (tone === "warn") return 2;
  return 1;
}
