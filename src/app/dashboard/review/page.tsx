import { ArrowRight, RotateCcw } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { LearningFolderCard } from "@/components/learning-folder-card";
import { PageHeader, ReviewSectionTabs } from "@/components/page-header";
import {
  academicTermKey,
  academicTermLabel,
  compareAcademicTerms,
  parseAcademicTermKey,
} from "@/lib/academic";
import { tryGetOwnerId } from "@/lib/auth";
import { listWrongItems, type WrongItem } from "@/lib/data/attempts";
import { listReviewQueue, type ReviewQueueItem } from "@/lib/data/reviews";
import { getExamFocus, listLoopItems } from "@/lib/data/wrong-loop";
import { kstDateKey } from "@/lib/kst";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { buildTodaySession, groupLoopByTopic, type LoopTopic } from "@/lib/wrong-loop";

export const dynamic = "force-dynamic";

const reviewPath = "/dashboard/review";
const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  weekday: "short",
  timeZone: "Asia/Seoul",
});

const primaryAction =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent px-4 text-sm wght-620 text-on-accent hover:opacity-90";
const textAction =
  "inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm wght-560 text-fg-muted hover:bg-surface-strong hover:text-fg";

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
      <PageHeader title="오답 복습" />
      <section role="alert" className="mt-5 glass-card rounded-[18px] p-5 sm:p-6">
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

function folderStatus(ready: number, upcoming: number) {
  return [ready > 0 && `지금 복습 ${ready}문제`, upcoming > 0 && `예정 ${upcoming}문제`]
    .filter(Boolean)
    .join(" · ");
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
        .select("id, name, semester_year, semester_term")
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
  const courseFolders = new Map<string, { ready: Set<string>; upcoming: number }>();
  function folderStats(courseId: string | null) {
    const id = folderOf(courseId);
    const existing = courseFolders.get(id);
    if (existing) return existing;
    const stats = { ready: new Set<string>(), upcoming: 0 };
    courseFolders.set(id, stats);
    return stats;
  }
  for (const item of allItems) {
    folderStats(item.courseId).ready.add(`${item.quizId}:${item.questionId}`);
  }
  for (const item of allQueue) {
    const stats = folderStats(item.courseId);
    if (isDue(item)) stats.ready.add(`${item.quizId}:${item.questionId}`);
    else stats.upcoming++;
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
  const readyCount = [...courseFolders].reduce(
    (count, [id, stats]) => (matchesFolder(id) ? count + stats.ready.size : count),
    0,
  );
  const items = allItems.filter(inFolder);
  const reviewQueue = allQueue.filter(inFolder);
  const dueItems = reviewQueue.filter(isDue);
  const upcomingItems = reviewQueue.filter((item) => !isDue(item));
  const dueGroups = groupQueue(dueItems);
  const upcomingGroups = groupQueue(upcomingItems, true);
  const wrongGroups = groupWrongItems(items);
  const loopInFolder = loopItems.filter(inFolder);
  const today = buildTodaySession(loopInFolder, examFocus, now);
  const loopTopics = groupLoopByTopic(loopInFolder, examFocus, now).filter(
    (topic) => topic.remaining > 0 || topic.graduated > 0,
  );
  const nextDue = dueGroups[0];
  const nextWrong = wrongGroups[0];
  const nextUpcoming = upcomingGroups[0];
  const hasItems = items.length > 0 || reviewQueue.length > 0 || loopInFolder.length > 0;
  const termFolders = new Map<string, { courses: number; ready: number; upcoming: number }>();
  for (const [id, stats] of courseFolders) {
    const key = termOf(id);
    const current = termFolders.get(key) ?? { courses: 0, ready: 0, upcoming: 0 };
    current.courses += 1;
    current.ready += stats.ready.size;
    current.upcoming += stats.upcoming;
    termFolders.set(key, current);
  }
  const sortedTerms = [...termFolders].sort(([left], [right]) => {
    const a = parseAcademicTermKey(left);
    const b = parseAcademicTermKey(right);
    return a && b ? compareAcademicTerms(a, b) : Number(!a) - Number(!b);
  });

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
        eyebrow={
          selected
            ? termName(termOf(selected))
            : hasItems
              ? `과목 ${courseFolders.size}개의 틀린 문제와 복습 카드`
              : undefined
        }
        title={selected ? courseName(selected) : "복습"}
      />

      {hasItems && (selected || termKey) && (
        <dl className="glass-card home-glass mt-5 grid grid-cols-3 divide-x divide-line rounded-[22px]">
          <ReviewStat label="지금 복습" value={readyCount} />
          <ReviewStat label="복습 예정" value={upcomingItems.length} />
          <ReviewStat label="남은 오답" value={items.length} />
        </dl>
      )}

      {today.total > 0 && (
        <section
          aria-labelledby="loop-today-title"
          className="glass-card home-glass mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-[28px] px-5 py-5 sm:px-7"
        >
          <div className="min-w-0">
            <h2 id="loop-today-title" className="text-[14px] wght-600 text-accent">
              오답 졸업
            </h2>
            <p className="mt-1 text-[15px] text-fg-muted">
              어제 틀린 문제와 며칠 전 다시 맞힌 문제의 비슷한 새 문제예요.
            </p>
          </div>
          <Link href="/dashboard/review/today" className={primaryAction}>
            오늘 다시 풀 문제 {today.total}개 <ArrowRight aria-hidden size={15} />
          </Link>
        </section>
      )}

      {hasItems && !selected && (
        <section
          aria-label="다음 복습"
          className="glass-card home-glass mt-5 rounded-[28px] px-5 pb-5 pt-5 sm:px-7 sm:pb-6 sm:pt-6"
        >
          <p className="text-[14px] wght-600 text-accent">
            {nextDue ? "지금 복습" : nextWrong ? "다시 풀 오답" : "다음 복습"}
          </p>
          <div className="mt-1 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div className="min-w-0">
              <p className="flex items-baseline gap-1.5 text-fg">
                <span className="text-[48px] leading-none wght-600 tabular-nums tracking-[-0.03em]">
                  {readyCount}
                </span>
                <span className="text-[16px] wght-500 text-fg-muted">문제</span>
              </p>
              <h2 className="mt-2 break-words text-[18px] leading-snug wght-600 text-fg">
                {nextDue?.title ?? nextWrong?.title ?? nextUpcoming?.title}
              </h2>
              <p className="mt-1 text-[14px] text-fg-muted">
                {nextUpcoming ? (
                  <>
                    다음 예정{" "}
                    <time dateTime={nextUpcoming.dueAt}>
                      {dateFormat.format(new Date(nextUpcoming.dueAt))}
                    </time>
                    , 남은 오답 {items.length}문제
                  </>
                ) : (
                  `남은 오답 ${items.length}문제`
                )}
              </p>
            </div>
            {nextDue ? (
              <Link href={`/dashboard/quiz/${nextDue.quizId}/review`} className={primaryAction}>
                복습 시작 <ArrowRight aria-hidden size={15} />
              </Link>
            ) : nextWrong ? (
              <Link href={`/dashboard/quiz/${nextWrong.quizId}/wrong`} className={primaryAction}>
                오답 다시 풀기 <ArrowRight aria-hidden size={15} />
              </Link>
            ) : nextUpcoming ? (
              <Link
                href={reviewHref(
                  termOf(folderOf(nextUpcoming.courseId)),
                  folderOf(nextUpcoming.courseId),
                )}
                className={textAction}
              >
                예정 목록 보기 <ArrowRight aria-hidden size={15} />
              </Link>
            ) : null}
          </div>
        </section>
      )}

      {!selected && hasItems && (
        <section className="mt-8" aria-labelledby="review-folders-title">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-1">
            <h2 id="review-folders-title" className="text-[20px] wght-600 text-fg">
              과목 골라 바로 복습
            </h2>
            <span className="text-[13px] text-fg-muted">지금 풀 문제가 많은 과목이 먼저 와요</span>
          </div>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {[...courseFolders]
              .filter(([id]) => !termKey || termOf(id) === termKey)
              .sort(
                ([a, sa], [b, sb]) =>
                  sb.ready.size - sa.ready.size || courseName(a).localeCompare(courseName(b), "ko"),
              )
              .map(([id, stats]) => (
                <LearningFolderCard
                  key={id}
                  href={reviewHref(termOf(id), id)}
                  name={courseName(id)}
                  detail={
                    termKey
                      ? folderStatus(stats.ready.size, stats.upcoming)
                      : `${termName(termOf(id))}, ${folderStatus(stats.ready.size, stats.upcoming)}`
                  }
                />
              ))}
          </ul>
          {!termKey && sortedTerms.length > 1 && (
            <nav
              aria-label="학기별로 보기"
              className="mt-4 flex flex-wrap items-center gap-x-1 gap-y-1 px-1 text-[13px] text-fg-muted"
            >
              <span className="mr-1">학기별로 보기</span>
              {sortedTerms.map(([key]) => (
                <Link key={key} href={reviewHref(key)} className={textAction}>
                  {termName(key)}
                </Link>
              ))}
            </nav>
          )}
        </section>
      )}

      {selected && dueGroups.length > 0 && (
        <QueueSection title="지금 복습할 문제" groups={dueGroups} />
      )}
      {selected && wrongGroups.length > 0 && (
        <section className="mt-7" aria-labelledby="remaining-mistakes">
          <h2 id="remaining-mistakes" className="px-1 text-[18px] wght-600 text-fg">
            남은 오답
          </h2>
          <ul className="glass-card home-glass mt-3 divide-y divide-line overflow-hidden rounded-[22px]">
            {wrongGroups.map((group) => (
              <li
                key={group.quizId}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 sm:px-4"
              >
                <div className="min-w-0 flex-1 basis-44 py-1">
                  <h3 className="break-words text-[15px] wght-600 text-fg">{group.title}</h3>
                  <p className="mt-1 text-xs text-fg-muted">오답 {group.count}문제</p>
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
                    다시 풀기 <ArrowRight aria-hidden size={14} />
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
        <section className="glass-card home-glass mt-6 rounded-[28px] px-5 py-9 sm:px-7">
          <h2 className="text-xl wght-600 text-fg">
            {termKey ? "이 폴더에서 복습할 문제가 없어요" : "지금 복습할 문제가 없어요"}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-fg-muted">
            문제를 풀고 틀린 문제가 생기면 여기에 모여요.
          </p>
          <Link className={`${primaryAction} mt-5`} href="/dashboard/study">
            자료에서 문제 만들기 <ArrowRight aria-hidden size={15} />
          </Link>
        </section>
      )}
    </AppleShell>
  );
}

function ReviewStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-0 px-3 py-3 sm:px-5 sm:py-4">
      <dt className="text-xs wght-560 text-fg-muted">{label}</dt>
      <dd className="mt-1 flex items-baseline gap-1 text-fg">
        <span className="text-2xl leading-none wght-600 tabular-nums">{value}</span>
        <span className="text-xs text-fg-muted">문제</span>
      </dd>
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
    <section className="mt-7" aria-labelledby={headingId}>
      <h2 id={headingId} className="px-1 text-[18px] wght-600 text-fg">
        {title}
      </h2>
      <ul className="glass-card home-glass mt-3 divide-y divide-line overflow-hidden rounded-[22px]">
        {groups.map((group) => (
          <li key={`${group.quizId}:${group.dueAt}`}>
            <Link
              href={`/dashboard/quiz/${group.quizId}${upcoming ? "" : "/review"}`}
              className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 hover:bg-surface-strong"
            >
              <div className="min-w-0 flex-1 basis-44">
                <h3 className="break-words text-[15px] wght-600 text-fg">{group.title}</h3>
                <p className="mt-1 text-xs text-fg-muted">
                  {upcoming && (
                    <>
                      <time dateTime={group.dueAt}>{dateFormat.format(new Date(group.dueAt))}</time>{" "}
                      ·{" "}
                    </>
                  )}
                  {group.count}문제
                </p>
              </div>
              <span className="flex items-center gap-1.5 text-sm wght-560 text-accent">
                {upcoming ? "문제 모음" : "복습 시작"} <ArrowRight aria-hidden size={14} />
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
    <section className="mt-7" aria-labelledby="topic-note">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-1">
        <h2 id="topic-note" className="text-[18px] wght-600 text-fg">
          유형별 오답 노트
        </h2>
        <span className="text-[13px] text-fg-muted">
          같은 문제와 비슷한 새 문제를 연달아 맞히면 졸업해요
        </span>
      </div>
      <ul className="glass-card home-glass mt-3 divide-y divide-line overflow-hidden rounded-[22px]">
        {topics.slice(0, 12).map((topic) => (
          <li
            key={`${topic.courseId ?? ""}:${topic.topic}`}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3"
          >
            <div className="min-w-0 flex-1 basis-48">
              <h3 className="flex flex-wrap items-center gap-2 break-words text-[15px] wght-600 text-fg">
                {topic.topic}
                {topic.inExam && (
                  <span className="rounded-full bg-[var(--color-urgent-soft)] px-2 py-0.5 text-[11px] wght-560 text-[var(--color-urgent-strong)]">
                    시험 범위
                  </span>
                )}
              </h3>
              <p className="mt-1 text-xs text-fg-muted">
                {[
                  courseName && topic.courseId ? courseName(topic.courseId) : null,
                  topic.remaining > 0 ? `남은 ${topic.remaining}문제` : "모두 졸업",
                  topic.twin > 0 ? `비슷한 문제 단계 ${topic.twin}` : null,
                  topic.graduated > 0 ? `졸업 ${topic.graduated}` : null,
                  `틀린 횟수 ${topic.misses}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            {topic.dueNow > 0 && (
              <Link href="/dashboard/review/today" className={textAction}>
                오늘 {topic.dueNow}문제 <ArrowRight aria-hidden size={14} />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
