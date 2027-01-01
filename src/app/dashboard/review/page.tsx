import { ChevronRight, RotateCcw } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";
import { AppleShell } from "@/components/apple-shell";
import { CourseStack } from "@/components/course-stack";
import ui from "@/components/group.module.css";
import { PageHeader, ReviewSectionTabs } from "@/components/page-header";
import plain from "@/components/plain.module.css";
import {
  academicTermKey,
  academicTermLabel,
  compareAcademicTerms,
  parseAcademicTermKey,
} from "@/lib/academic";
import { tryGetOwnerId } from "@/lib/auth";
import { archButton } from "@/lib/course-arch";
import { buildDailyReview, buildTodaysReview, pickTodaysCards } from "@/lib/daily-review";
import { listWrongItems, type WrongItem } from "@/lib/data/attempts";
import { listReviewQueue, type ReviewQueueItem } from "@/lib/data/reviews";
import { getExamFocus, listLoopItems } from "@/lib/data/wrong-loop";
import { kstDateKey } from "@/lib/kst";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { groupLoopByTopic, type LoopTopic } from "@/lib/wrong-loop";
import { DailyReviewHero } from "./daily-review-hero";
import styles from "./review.module.css";
import { ReviewCourses } from "./review-courses";

export const dynamic = "force-dynamic";

/** Blocks the page can stack before the pile leaves the first screen. */
const PILE_MAX = 6;

const reviewPath = "/dashboard/review";
const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: "Asia/Seoul",
});

const primaryAction =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-[16px] bg-action px-4 text-sm wght-620 text-on-action hover:opacity-90";
const textAction =
  "inline-flex min-h-11 items-center gap-1.5 rounded-[16px] px-2 text-sm wght-560 text-fg-muted hover:bg-surface-strong hover:text-fg";

function reviewHref(term: string, course?: string) {
  const params = new URLSearchParams({ term });
  if (course) params.set("course", course);
  return `${reviewPath}?${params}`;
}

function reviewHrefFrom(params: { term?: string; course?: string }) {
  return params.term ? reviewHref(params.term, params.course) : reviewPath;
}

function ReviewLoadError({ retryHref }: { retryHref: string }) {
  return (
    <AppleShell width="wide">
      <ReviewSectionTabs current="review" />
      <PageHeader title="복습" />
      <section role="alert" className="mt-5">
        <h2 className="text-lg wght-620 text-fg">복습 목록을 불러오지 못했어요</h2>
        <p className="mt-1.5 text-sm text-fg-muted">
          복습할 문제가 없는 게 아니라 잠깐 연결이 끊긴 거예요. 잠시 후 다시 불러와 주세요.
        </p>
        <a href={retryHref} className={`${primaryAction} mt-5`}>
          <RotateCcw aria-hidden size={15} /> 다시 불러오기
        </a>
      </section>
    </AppleShell>
  );
}

function termName(key: string) {
  const term = parseAcademicTermKey(key);
  return term ? academicTermLabel(term.year, term.term) : "학기 미지정";
}

export default async function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ term?: string; course?: string }>;
}) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const params = await searchParams;
  let allItems: WrongItem[];
  let allQueue: ReviewQueueItem[];
  // The graduation loop is an addition here: if it cannot load, the review lists still show.
  const loopLoad = Promise.all([
    listLoopItems(ownerId).catch(() => []),
    getExamFocus(ownerId).catch(() => new Map<string, { scopeMaterialIds: string[] }>()),
  ]);
  try {
    [allItems, allQueue] = await Promise.all([
      listWrongItems({ ownerId, sinceDays: null, limit: 5000, strict: true }),
      listReviewQueue(ownerId, { strict: true }),
    ]);
  } catch (error) {
    // Showing "nothing to review" here would make a student skip reviews
    // that are actually due, so a load failure gets its own message.
    console.error("[review] load failed", error);
    return <ReviewLoadError retryHref={reviewHrefFrom(params)} />;
  }
  const [loopItems, examFocus] = await loopLoad;
  const courseIds = [
    ...new Set(
      [...allItems, ...allQueue, ...loopItems].flatMap((item) =>
        item.courseId ? [item.courseId] : [],
      ),
    ),
  ];
  const { data: courses } = courseIds.length
    ? await getAdminSupabase()
        .from("courses")
        .select("id, name, color, semester_year, semester_term")
        .eq("owner_id", ownerId)
        .in("id", courseIds)
    : { data: [] };
  const known = new Map((courses ?? []).map((course) => [course.id, course]));
  const folderOf = (courseId: string | null) =>
    courseId && known.has(courseId) ? courseId : "unassigned";
  const termOf = (courseId: string) => {
    const course = known.get(courseId);
    return course?.semester_year && course.semester_term
      ? academicTermKey(course.semester_year, course.semester_term)
      : "personal";
  };
  const courseName = (id: string) => known.get(id)?.name ?? "과목 미지정";
  const now = Date.now();
  const isDue = (item: ReviewQueueItem) => Date.parse(item.dueAt) <= now;
  // Today's share of the cards; the rest of a backlog counts as upcoming.
  const todayQueue = pickTodaysCards(loopItems, allQueue, examFocus, now).cards;
  const inTodayQueue = new Set(todayQueue.map((item) => item.id));
  const courseFolders = new Map<string, { today: number; wrong: number; upcoming: number }>();
  function folderStats(courseId: string | null) {
    const id = folderOf(courseId);
    const existing = courseFolders.get(id);
    if (existing) return existing;
    const stats = { today: 0, wrong: 0, upcoming: 0 };
    courseFolders.set(id, stats);
    return stats;
  }
  for (const item of allItems) folderStats(item.courseId).wrong++;
  for (const item of allQueue) {
    // A course with only due cards still needs its folder: today's review counts it.
    const stats = folderStats(item.courseId);
    if (!isDue(item) || !inTodayQueue.has(item.id)) stats.upcoming++;
  }
  for (const item of loopItems) folderStats(item.courseId);
  for (const [id, stats] of courseFolders) {
    const inCourse = (item: { courseId: string | null }) => folderOf(item.courseId) === id;
    stats.today = buildDailyReview(
      loopItems.filter(inCourse),
      todayQueue.filter(inCourse),
      examFocus,
      now,
    ).total;
  }

  const termKey =
    parseAcademicTermKey(params.term) || params.term === "personal"
      ? params.term
      : params.course && courseFolders.has(params.course)
        ? termOf(params.course)
        : undefined;
  const selected =
    params.course &&
    termKey &&
    courseFolders.has(params.course) &&
    termOf(params.course) === termKey
      ? params.course
      : null;
  const matchesFolder = (id: string) =>
    (!termKey || termOf(id) === termKey) && (!selected || id === selected);
  const inFolder = (item: { courseId: string | null }) => matchesFolder(folderOf(item.courseId));
  // Today's review always covers every course: it is one queue, opened from one place.
  const daily = buildTodaysReview(loopItems, allQueue, examFocus, now);
  const folderToday = [...courseFolders].reduce(
    (count, [id, stats]) => (matchesFolder(id) ? count + stats.today : count),
    0,
  );
  const items = allItems.filter(inFolder);
  const reviewQueue = allQueue.filter(inFolder);
  const dueItems = reviewQueue.filter((item) => isDue(item) && inTodayQueue.has(item.id));
  const upcomingItems = reviewQueue.filter((item) => !isDue(item));
  const dueGroups = groupQueue(dueItems);
  const upcomingGroups = groupQueue(upcomingItems, true);
  const wrongGroups = groupWrongItems(items);
  const loopInFolder = loopItems.filter(inFolder);
  const loopTopics = groupLoopByTopic(loopInFolder, examFocus, now).filter(
    (topic) => topic.remaining > 0 || topic.graduated > 0,
  );
  const nextWrong = wrongGroups[0];
  const nextUpcoming = upcomingGroups[0];
  const hasItems = items.length > 0 || reviewQueue.length > 0 || loopInFolder.length > 0;
  const termFolders = new Set<string>();
  for (const id of courseFolders.keys()) termFolders.add(termOf(id));
  const sortedTerms = [...termFolders].sort((left, right) => {
    const a = parseAcademicTermKey(left);
    const b = parseAcademicTermKey(right);
    return a && b ? compareAcademicTerms(a, b) : Number(!a) - Number(!b);
  });

  /** Most to do today first. */
  const folders = [...courseFolders].sort(
    ([a, sa], [b, sb]) =>
      sb.today - sa.today ||
      sb.wrong - sa.wrong ||
      courseName(a).localeCompare(courseName(b), "ko"),
  );

  const folderCourses = folders.map(([id, stats]) => ({
    id,
    href: reviewHref(termOf(id), id),
    name: courseName(id),
    color: known.get(id)?.color,
    term: !termKey && sortedTerms.length > 1 ? termName(termOf(id)) : null,
    ...stats,
  }));
  // Like the number above it, the pile holds every course, whichever term is open.
  const pile = folderCourses.filter((course) => course.today > 0).slice(0, PILE_MAX);
  const resting = folderCourses.filter(
    (course) => !pile.includes(course) && matchesFolder(course.id),
  );

  return (
    <AppleShell width="wide">
      <ReviewSectionTabs current="review" />
      {termKey && (
        <nav
          aria-label="복습 폴더 경로"
          className="-ml-2 mb-2 flex flex-wrap items-center gap-x-2 text-sm text-fg-muted"
        >
          <Link className={textAction} href={reviewPath}>
            전체 학기
          </Link>
          <span aria-hidden>›</span>
          {selected ? (
            <Link className={textAction} href={reviewHref(termKey)}>
              {termName(termKey)}
            </Link>
          ) : (
            <span aria-current="page">{termName(termKey)}</span>
          )}
          {selected && (
            <>
              <span aria-hidden>›</span>
              <span aria-current="page" className="break-words">
                {courseName(selected)}
              </span>
            </>
          )}
        </nav>
      )}

      <PageHeader
        eyebrow={selected ? termName(termOf(selected)) : undefined}
        title={selected ? courseName(selected) : "복습"}
      />

      {hasItems && selected && (
        <CourseStack
          name={courseName(selected)}
          color={known.get(selected)?.color}
          stage={folderToday > 0 || items.length > 0 ? "due" : 4}
          className={styles.arch}
        />
      )}
      {hasItems && (selected || termKey) && (
        <dl className={styles.facts}>
          <ReviewStat label="오늘 복습" value={folderToday} />
          <ReviewStat label="복습 예정" value={reviewQueue.length - dueItems.length} />
          <ReviewStat label="남은 오답" value={items.length} />
        </dl>
      )}

      {hasItems && !selected && (
        <DailyReviewHero
          course={folderCourses[0] ?? null}
          pile={pile}
          daily={daily}
          wrongCount={items.length}
          nextWrong={nextWrong ? { title: nextWrong.title, quizId: nextWrong.quizId } : null}
          upcomingHref={
            nextUpcoming
              ? reviewHref(termOf(folderOf(nextUpcoming.courseId)), folderOf(nextUpcoming.courseId))
              : null
          }
          allCoursesNote={!!termKey}
        />
      )}

      {!selected && resting.length > 0 && (
        <section className={plain.section} aria-labelledby="review-folders-title">
          <h2 id="review-folders-title" className={plain.title}>
            {pile.length > 0 ? "다른 과목" : "과목"}
          </h2>
          <ReviewCourses courses={resting} />
        </section>
      )}
      {hasItems && !termKey && sortedTerms.length > 1 && (
        <nav
          aria-label="학기별로 보기"
          className="mt-6 flex flex-wrap items-center gap-x-1 gap-y-1 px-1 text-[16px] text-fg-muted"
        >
          <span className="mr-1">학기별로 보기</span>
          {sortedTerms.map((key) => (
            <Link key={key} href={reviewHref(key)} className={textAction}>
              {termName(key)}
            </Link>
          ))}
        </nav>
      )}

      {selected && dueGroups.length > 0 && (
        <QueueSection title="오늘 다시 볼 문제" groups={dueGroups} />
      )}
      {selected && wrongGroups.length > 0 && (
        <section className="mt-10" aria-labelledby="remaining-mistakes">
          <h2 id="remaining-mistakes" className="text-[20px] wght-680 tracking-[-0.03em] text-fg">
            남은 오답
          </h2>
          <ul className="mt-1.5 divide-y divide-line">
            {wrongGroups.map((group) => (
              <li key={group.quizId} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                <div className="min-w-0 flex-1 basis-44 py-1">
                  <h3 className="break-words text-[16px] wght-600 text-fg">{group.title}</h3>
                  <p className="mt-1 text-[14px] text-sub">오답 {group.count}문제</p>
                </div>
                <div className="flex flex-wrap gap-0.5">
                  {group.materialId && (
                    <Link
                      href={`/dashboard/study/${group.courseId ?? "unassigned"}/${group.materialId}`}
                      className={textAction}
                    >
                      자료 보기
                    </Link>
                  )}
                  <Link href={`/dashboard/quiz/${group.quizId}/wrong`} className={textAction}>
                    다시 풀기 <ChevronRight aria-hidden size={14} />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {selected && upcomingGroups.length > 0 && (
        <QueueSection title="예정된 복습" groups={upcomingGroups} upcoming />
      )}
      {loopTopics.length > 0 && (
        <TopicNote topics={loopTopics} courseName={selected ? null : courseName} />
      )}
      {!hasItems && (
        <section className={styles.none}>
          <CourseStack tone="orange" stage={0} className={styles.arch} />
          <h2>{termKey ? "이 폴더에서 복습할 문제가 없어요" : "복습할 문제가 아직 없어요"}</h2>
          <p>문제를 풀고 틀린 문제가 생기면 여기에 모여요.</p>
          <Link
            className={ui.stone}
            style={archButton("orange") as CSSProperties}
            href="/dashboard/study"
          >
            공부하러 가기
          </Link>
        </section>
      )}
    </AppleShell>
  );
}

function ReviewStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex min-w-0 flex-col-reverse">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

type QueueGroup = {
  quizId: string;
  title: string;
  courseId: string | null;
  count: number;
  dueAt: string;
};

function groupQueue(items: ReviewQueueItem[], byDate = false): QueueGroup[] {
  const groups = new Map<string, QueueGroup>();
  for (const item of items) {
    const key = byDate ? `${item.quizId}:${kstDateKey(item.dueAt)}` : item.quizId;
    const current = groups.get(key);
    if (current) current.count++;
    else
      groups.set(key, {
        quizId: item.quizId,
        title: item.quizTitle,
        courseId: item.courseId,
        count: 1,
        dueAt: item.dueAt,
      });
  }
  return [...groups.values()];
}

function QueueSection({
  title,
  groups,
  upcoming = false,
}: {
  title: string;
  groups: QueueGroup[];
  upcoming?: boolean;
}) {
  const headingId = upcoming ? "upcoming-review" : "due-review";
  return (
    <section className="mt-10" aria-labelledby={headingId}>
      <h2 id={headingId} className="text-[20px] wght-680 tracking-[-0.03em] text-fg">
        {title}
      </h2>
      <ul className="mt-1.5 divide-y divide-line">
        {groups.map((group) => (
          <li key={`${group.quizId}:${group.dueAt}`}>
            <Link
              href={`/dashboard/quiz/${group.quizId}${upcoming ? "" : "/review"}`}
              className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3"
            >
              <div className="min-w-0 flex-1 basis-44">
                <h3 className="break-words text-[16px] wght-600 text-fg">{group.title}</h3>
                <p className="mt-1 text-[14px] text-sub">
                  {upcoming && (
                    <>
                      <time dateTime={group.dueAt}>{dateFormat.format(new Date(group.dueAt))}</time>
                      ,{" "}
                    </>
                  )}
                  {group.count}문제
                </p>
              </div>
              <span className="flex items-center gap-1.5 text-sm wght-500 text-sub">
                {upcoming ? "문제 모음" : "복습 시작"} <ChevronRight aria-hidden size={14} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function groupWrongItems(items: WrongItem[]) {
  type Group = {
    quizId: string;
    title: string;
    courseId: string | null;
    materialId: string | null;
    count: number;
  };
  const groups = new Map<string, Group>();
  for (const item of items) {
    const current = groups.get(item.quizId);
    if (current) current.count++;
    else
      groups.set(item.quizId, {
        quizId: item.quizId,
        title: item.quizTitle,
        courseId: item.courseId,
        materialId: item.materialId,
        count: 1,
      });
  }
  return [...groups.values()].sort((a, b) => b.count - a.count);
}

function TopicNote({
  topics,
  courseName,
}: {
  topics: LoopTopic[];
  /** Set when several courses are listed together, to name each topic's course. */
  courseName: ((id: string) => string) | null;
}) {
  return (
    <section className="mt-10" aria-labelledby="topic-note">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 id="topic-note" className="text-[20px] wght-680 tracking-[-0.03em] text-fg">
          유형별 오답 노트
        </h2>
        <span className="text-[15px] text-sub">
          같은 문제와 비슷한 새 문제를 연달아 맞히면 졸업해요
        </span>
      </div>
      <ul className="mt-1.5 divide-y divide-line">
        {topics.slice(0, 12).map((topic) => (
          <li
            key={`${topic.courseId ?? ""}:${topic.topic}`}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3"
          >
            <div className="min-w-0 flex-1 basis-48">
              <h3 className="flex flex-wrap items-center gap-2 break-words text-[16px] wght-600 text-fg">
                {topic.topic}
                {topic.inExam && (
                  <span className="rounded-[16px] bg-[var(--color-urgent-soft)] px-2 py-0.5 text-[15px] wght-560 text-[var(--color-urgent-strong)]">
                    시험 범위
                  </span>
                )}
              </h3>
              <p className="mt-1 text-[14px] text-sub">
                {[
                  courseName && topic.courseId ? courseName(topic.courseId) : null,
                  topic.remaining > 0 ? `남은 ${topic.remaining}문제` : "모두 졸업",
                  topic.twin > 0 ? `비슷한 문제 단계 ${topic.twin}` : null,
                  topic.graduated > 0 ? `졸업 ${topic.graduated}` : null,
                  `틀린 횟수 ${topic.misses}`,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </div>
            {topic.dueNow > 0 && (
              <Link href="/dashboard/review/today" className={textAction}>
                오늘 {topic.dueNow}문제 <ChevronRight aria-hidden size={14} />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
