import { notFound } from "next/navigation";
import { DailyReviewHero } from "@/app/dashboard/review/daily-review-hero";
import { ReviewCourses } from "@/app/dashboard/review/review-courses";
import { QuizAsk } from "@/app/dashboard/study/[course]/[material]/quiz-ask";
import { AppleShell } from "@/components/apple-shell";
import { MobileTabBar, MobileTopbar } from "@/components/mobile-nav";
import { PageHeader, ReviewSectionTabs } from "@/components/page-header";
import plain from "@/components/plain.module.css";
import { TimetableDialogPreview } from "./timetable-dialog-preview";

export const dynamic = "force-dynamic";

/**
 * Fictional data for the merged review entry, the question ask after a summary, and the
 * timetable replace dialog. Local UI checks only; never served in production.
 */
export default async function ReviewMergePreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; chrome?: string }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  const { view = "review", chrome } = await searchParams;

  if (view === "ask")
    return (
      <AppleShell width="wide">
        <PageHeader eyebrow="운영체제 · 강의자료" title="3장 프로세스 스케줄링" />
        <QuizAsk
          courseSlug="운영체제"
          materialId="00000000-0000-4000-8000-0000000000a1"
          materialTitle="3장 프로세스 스케줄링"
          materialType="lecture"
          className="mt-6"
        />
        <section className="glass-card mt-6 rounded-[24px] px-5 py-6 sm:px-7">
          <h2 className="text-[18px] wght-620 text-fg">핵심 요약</h2>
          <ul className="mt-3 space-y-2 text-[15px] leading-relaxed text-fg">
            <li>• 스케줄러는 준비 큐의 프로세스 중 다음에 CPU를 쓸 것을 고른다.</li>
            <li>• FCFS는 도착 순서대로, SJF는 실행 시간이 짧은 순서대로 실행한다.</li>
            <li>• 라운드 로빈은 시간 할당량이 끝나면 다음 프로세스로 넘긴다.</li>
          </ul>
        </section>
      </AppleShell>
    );

  if (view === "timetable")
    return (
      <AppleShell width="wide">
        <PageHeader title="시간표 가져오기" />
        <TimetableDialogPreview removed={["선형대수", "철학의 이해"]} />
      </AppleShell>
    );

  const courses = [
    { id: "os", name: "운영체제", color: "#e0445e", today: 5, wrong: 0, upcoming: 12 },
    { id: "dm", name: "이산수학", color: "#8b6fd0", today: 3, wrong: 4, upcoming: 6 },
    { id: "ds", name: "자료구조", color: "#3b82f6", today: 1, wrong: 2, upcoming: 0 },
    { id: "la", name: "선형대수", color: "#34a37a", today: 0, wrong: 0, upcoming: 8 },
  ].map((course) => ({ ...course, href: "#" }));
  const page = (
    <AppleShell width="wide">
      <ReviewSectionTabs current="review" />
      <PageHeader title="복습" />
      <DailyReviewHero
        course={{ name: "운영체제", color: "#e0445e" }}
        pile={courses.slice(0, 3)}
        daily={{
          total: 9,
          held: 0,
          waitingTwins: 1,
          nextDueAt: null,
          blocks: [
            {
              kind: "retry",
              quizId: "q1",
              title: "이산수학 6장",
              questionIds: [1, 2],
              inExam: true,
            },
            { kind: "twin", quizId: "q2", title: "이산수학 5장", questionIds: [3], inExam: false },
            {
              kind: "memory",
              quizId: "q3",
              title: "운영체제 3장",
              questionIds: [1, 2, 3, 4, 5],
              inExam: false,
            },
          ],
        }}
        wrongCount={6}
        nextWrong={null}
        upcomingHref={null}
        allCoursesNote={false}
      />
      <section className={plain.section}>
        <h2 className={plain.title}>다른 과목</h2>
        <ReviewCourses courses={courses.slice(3)} />
      </section>
    </AppleShell>
  );
  if (!chrome) return page;
  // With the app's bars, for the landing page's picture.
  return (
    <div className="flex h-screen-safe flex-col overflow-hidden">
      <MobileTopbar />
      <main data-dashboard-scroll className="min-h-0 flex-1 overflow-y-auto">
        {page}
      </main>
      <MobileTabBar />
    </div>
  );
}
