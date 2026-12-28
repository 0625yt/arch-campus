import { notFound } from "next/navigation";
import { weekDateKeys } from "@/app/dashboard/day-arch-model";
import { AppleShell } from "@/components/apple-shell";
import { GlobalTopbar } from "@/components/global-topbar";
import { LectureUploadStrip } from "@/components/lecture-upload-status";
import { MobileTabBar, MobileTopbar } from "@/components/mobile-nav";
import { DASHBOARD_SCROLL } from "@/lib/dashboard-scroll";
import type { EventView } from "@/lib/data/events";
import type { CourseListItem } from "@/lib/data/materials";
import type { QuizSolveView } from "@/lib/data/quizzes";
import { DISCRETE_MATH_R3 } from "@/lib/exam-paper/fixtures/discrete-math-r3";
import { MULTI_SUBJECT_SAMPLE } from "@/lib/exam-paper/fixtures/multi-subject-sample";
import { addDaysToDateKey, kstDateKey, kstDateKeyToIso } from "@/lib/kst";
import { CalendarBoard } from "../../dashboard/calendar/calendar-board";
import styles from "../../dashboard/campus.module.css";
import { DashboardClient } from "../../dashboard/dashboard-client";
import { QuizResultView } from "../../dashboard/quiz/[quizId]/quiz-result-view";
import { QuizSolver } from "../../dashboard/quiz/[quizId]/quiz-solver";
import { GenerateButton } from "../../dashboard/study/[course]/[material]/generate-button";
import { ReplaceFailedMaterial } from "../../dashboard/study/[course]/[material]/replace-failed-material";
import { CourseSpace } from "../../dashboard/study/[course]/course-space";
import { ExamEditor } from "../../dashboard/study/[course]/exam/exam-editor";
import { LectureView } from "../../dashboard/study/[course]/lectures/[lecture]/lecture-view";
import { LectureExamPoints } from "../../dashboard/study/[course]/lectures/lecture-exam-points";
import { LectureList } from "../../dashboard/study/[course]/lectures/lecture-list";
import { LectureRecorder } from "../../dashboard/study/[course]/lectures/lecture-recorder";
import { UploadZone } from "../../dashboard/study/[course]/upload-zone";
import { StudyWorkspace } from "../../dashboard/study/study-workspace";
import { TodayOverview } from "../../dashboard/today/today-overview";
import ToolsPage from "../../dashboard/tools/page";
import { ToolWorkbench } from "../../dashboard/tools/tool-workbench";
import { demoLecture, demoLectureList } from "../lecture-fixture";
import { demoQuiz } from "../material-fixtures";

export const dynamic = "force-dynamic";

const courses: CourseListItem[] = [
  {
    id: "preview-algorithms",
    name: "알고리즘 기초",
    professor: "한교수",
    color: "#8aa6c1",
    schedule: ["금 13:00-14:30"],
    location: "공학관 401",
    materialCount: 3,
    category: "semester",
    semesterYear: 2026,
    semesterTerm: "spring",
    credits: 3,
    grade: "A0",
  },
  {
    id: "preview-structures",
    name: "자료구조",
    professor: "김교수",
    color: "#7aa6d6",
    schedule: ["월 09:00-10:30", "수 09:00-10:30"],
    location: "공학관 302",
    materialCount: 4,
    category: "semester",
    semesterYear: 2026,
    semesterTerm: "fall",
    credits: 3,
    grade: "A+",
  },
  {
    id: "preview-design",
    name: "인터랙션 디자인",
    professor: "이교수",
    color: "#c7b28e",
    schedule: ["화 10:00-12:00", "목 10:00-12:00"],
    location: "디자인관 201",
    materialCount: 2,
    category: "semester",
    semesterYear: 2026,
    semesterTerm: "fall",
    credits: 3,
    grade: "B+",
  },
  {
    id: "preview-statistics",
    name: "확률과 통계",
    professor: "박교수",
    color: "#9ebbaf",
    schedule: ["월 13:00-14:30", "수 13:00-14:30"],
    location: "자연과학관 103",
    materialCount: 3,
    category: "semester",
    semesterYear: 2026,
    semesterTerm: "fall",
    credits: 3,
    grade: null,
  },
  {
    id: "preview-english",
    name: "대학 영어",
    professor: "최교수",
    color: "#b0a2c7",
    schedule: ["화 14:00-15:30", "금 10:00-11:30"],
    location: "인문관 205",
    materialCount: 1,
    category: "semester",
    semesterYear: 2026,
    semesterTerm: "fall",
    credits: 2,
    grade: "P",
  },
  {
    id: "preview-project",
    name: "캡스톤 프로젝트",
    professor: "정교수",
    color: "#ccaaae",
    schedule: ["목 14:00-17:00"],
    location: "공학관 501",
    materialCount: 0,
    category: "semester",
    semesterYear: 2026,
    semesterTerm: "fall",
    credits: 3,
    grade: null,
  },
];

const todayDemoEvent: EventView = {
  id: "preview-deadline",
  courseId: "preview-structures",
  courseName: "자료구조",
  courseColor: "#7aa6d6",
  courseTermStart: null,
  courseTermEnd: null,
  kind: "assignment",
  title: "스택 실습 보고서",
  notes: null,
  startsAt: "2026-09-10T00:00:00Z",
  endsAt: "2026-09-11T14:59:00Z",
  allDay: false,
  weightPercent: null,
  confidence: null,
  confirmed: true,
  sourceMaterialId: null,
  sourceMaterialTitle: null,
  sourceMaterialType: null,
  color: null,
  location: "LMS 과제함",
  recurrenceRule: null,
  reminderMinutes: null,
};

/** A realistic week for `?view=calendar&demo=1` design checks. */
function calendarDemoEvents(): EventView[] {
  const today = kstDateKey(new Date());
  const at = (offset: number, time: string) => {
    const d = new Date(`${today}T${time}:00+09:00`);
    d.setUTCDate(d.getUTCDate() + offset);
    return d.toISOString();
  };
  const make = (
    id: string,
    kind: EventView["kind"],
    title: string,
    course: [string, string, string] | null,
    offset: number,
    start: string,
    end: string | null,
    allDay = false,
  ): EventView => ({
    ...todayDemoEvent,
    id,
    kind,
    title,
    courseId: course?.[0] ?? null,
    courseName: course?.[1] ?? null,
    courseColor: course?.[2] ?? null,
    startsAt: at(offset, start),
    endsAt: end ? at(offset, end) : null,
    allDay,
    location: null,
  });
  const os: [string, string, string] = ["c-os", "운영체제", "#7aa6d6"];
  const ds: [string, string, string] = ["c-ds", "자료구조", "#e8a87c"];
  const db: [string, string, string] = ["c-db", "데이터베이스", "#85c7a3"];
  return [
    make("e1", "class", "운영체제", os, 0, "09:00", "10:15"),
    make("e2", "class", "자료구조", ds, 0, "13:00", "14:15"),
    make("e3", "assignment", "스택 실습 보고서", ds, 1, "23:59", null),
    make("e4", "class", "데이터베이스", db, 1, "10:30", "11:45"),
    make("e5", "exam", "운영체제 중간고사", os, 3, "10:30", "11:45"),
    make("e6", "presentation", "DB 설계 발표", db, 5, "15:00", "16:00"),
    make("e7", "etc", "동아리 회의", null, 2, "19:00", "20:00"),
    make("e8", "class", "운영체제", os, 2, "09:00", "10:15"),
    make("e9", "assignment", "B-트리 과제", db, 8, "23:59", null),
  ];
}

/** Today and upcoming items for the home preview (`?demo=1`). */
function homeDemoEvents(): EventView[] {
  const base = calendarDemoEvents().filter((event) => event.kind !== "class");
  const today = kstDateKey(new Date());
  const at = (time: string) => new Date(`${today}T${time}:00+09:00`).toISOString();
  const common = { ...todayDemoEvent, location: null };
  return [
    {
      ...common,
      id: "home-today-report",
      kind: "assignment",
      title: "데이터베이스 설계 보고서",
      courseName: "데이터베이스",
      startsAt: at("17:00"),
      endsAt: null,
    },
    {
      ...common,
      id: "home-today-study",
      kind: "etc",
      title: "스터디 모임",
      courseName: null,
      courseId: null,
      startsAt: at("19:30"),
      endsAt: at("21:00"),
    },
    ...base,
  ];
}

/**
 * A student's full week for `?demo=week`: 4, 3, 5, 7, 11, 0 and 2 plans, Monday to Sunday.
 * `?demo=today` fills today instead, so the arch has colour whichever day it is opened.
 */
function homeDemoWeek(now: Date, fillToday = false): EventView[] {
  const monday = weekDateKeys(now)[0];
  const today = weekDateKeys(now).indexOf(kstDateKey(now));
  const plan = (
    day: number,
    title: string,
    from: string,
    to: string | null,
    location: string | null = null,
    kind: EventView["kind"] = "etc",
    color: string | null = null,
  ): EventView => ({
    ...todayDemoEvent,
    id: `week-${day}-${from}-${title}`,
    kind,
    title,
    location,
    color,
    courseId: null,
    courseName: null,
    courseColor: null,
    startsAt: kstDateKeyToIso(addDaysToDateKey(monday, day), from),
    endsAt: to && kstDateKeyToIso(addDaysToDateKey(monday, day), to),
  });
  const week = [
    plan(0, "헬스장", "17:00", "18:00", "체육관", "etc", "#5dcce2"),
    plan(0, "카페 알바", "19:00", "22:00", "정문 앞", "etc", "#f8a650"),
    plan(1, "동아리 모임", "18:00", "20:00", "학생회관 2층", "etc", "#f290c0"),
    plan(2, "팀플 회의", "15:00", "16:00", "중앙도서관 3층"),
    plan(2, "카페 알바", "17:00", "21:00", "정문 앞", "etc", "#f8a650"),
    plan(2, "스택 보고서", "23:59", null, null, "assignment", "#6d98f5"),
    plan(3, "점심 약속", "12:00", "13:00", "학생식당", "etc", "#f4d25c"),
    plan(3, "교수님 면담", "16:30", "17:30", "공학관 410", "etc", "#61d19a"),
    plan(3, "운영체제 스터디", "18:00", "19:30", "스터디룸 B", "etc", "#5dcce2"),
    plan(3, "카페 알바", "20:00", "22:00", "정문 앞", "etc", "#f8a650"),
    plan(3, "발표 영상", "23:59", null, null, "assignment", "#f290c0"),
    plan(4, "알고리즘 과제", "09:00", null, null, "assignment"),
    plan(4, "점심 약속", "12:00", "12:50", "학생식당", "etc", "#f4d25c"),
    plan(4, "도서관 반납", "14:40", null, "중앙도서관", "etc", "#6d98f5"),
    plan(4, "팀플 회의", "15:00", "16:00", "중앙도서관 3층"),
    plan(4, "헬스장", "17:00", "18:00", "체육관", "etc", "#5dcce2"),
    plan(4, "저녁 약속", "18:30", "20:00", "홍대입구역", "etc", "#f4d25c"),
    plan(4, "동아리 모임", "20:00", "21:00", "학생회관 2층", "etc", "#f290c0"),
    plan(4, "장보기", "21:00", "21:30", "집 앞", "etc", "#61d19a"),
    plan(4, "독후감", "23:59", null, null, "assignment", "#f67878"),
    plan(6, "장보기", "14:00", "15:00", "집 앞", "etc", "#f4d25c"),
    plan(6, "운영체제 스터디", "19:00", "21:00", "스터디룸 B", "etc", "#5dcce2"),
  ];
  if (!fillToday) return week;
  return [
    ...week.filter((event) => !event.id.startsWith(`week-${today}-`)),
    plan(today, "헬스장", "10:00", "11:00", "체육관", "etc", "#5dcce2"),
    plan(today, "팀플 회의", "15:00", "16:00", "중앙도서관 3층", "etc", "#61d19a"),
    plan(today, "저녁 약속", "18:30", "20:00", "홍대입구역", "etc", "#f4d25c"),
    plan(today, "카페 알바", "20:30", "22:30", "정문 앞", "etc", "#f8a650"),
    plan(today, "스택 보고서", "23:59", null, null, "assignment", "#6d98f5"),
  ];
}

const homeDemoMemory = {
  totalCards: 62,
  totalDue: 14,
  courses: [
    {
      courseId: "preview-structures",
      courseName: "자료구조",
      cardCount: 28,
      dueCount: 3,
      retention: 72,
      stabilityDays: 6,
    },
    {
      courseId: "preview-os",
      courseName: "운영체제",
      cardCount: 21,
      dueCount: 9,
      retention: 46,
      stabilityDays: 3,
    },
    {
      courseId: "preview-db",
      courseName: "데이터베이스",
      cardCount: 13,
      dueCount: 2,
      retention: 81,
      stabilityDays: 9,
    },
  ],
  dueCourses: [
    { courseId: "preview-structures", courseName: "자료구조", dueCount: 3, retention: 72 },
    { courseId: "preview-os", courseName: "운영체제", dueCount: 9, retention: 46 },
    { courseId: "preview-db", courseName: "데이터베이스", dueCount: 2, retention: 81 },
  ],
};

/**
 * `?view=paper&step=N`: the owner's reference paper, answers stripped, starting at blank N.
 * `&sample=multi`: the multi-subject sample (formulas, chemistry, code, tables, passage).
 */
function paperQuiz(step?: string, sample?: string): QuizSolveView {
  const source = sample === "multi" ? MULTI_SUBJECT_SAMPLE : DISCRETE_MATH_R3;
  const start = Math.max(0, Number(step ?? 1) - 1) || 0;
  const header = source[0].paper!.header;
  const questions = source.slice(start).map((q, index) => {
    const { compute: _c, recurrence: _r, steps: _s, ...paper } = q.paper!;
    return {
      id: q.id,
      kind: "short-answer" as const,
      difficulty: q.difficulty,
      topic: q.topic,
      stem: q.stem,
      placeholder: "",
      paper: index === 0 ? { ...paper, header } : paper,
    };
  });
  return {
    id: "preview-paper",
    materialId: null,
    courseId: null,
    courseName: sample === "multi" ? "여러 과목" : "이산수학",
    title: header?.title ?? "연습 시험지",
    difficulty: "보통",
    watermark: "",
    questions,
    total: questions.length,
    generationQuality: null,
    examReport: null,
  };
}

/** UI fixtures with fictional IDs. Never served in production. */
const previewProgress = {
  "preview-algorithms": {
    materials: 3,
    summarized: 1,
    quizzes: 0,
    dueCards: 0,
    retention: null,
  },
  "preview-structures": {
    materials: 4,
    summarized: 4,
    quizzes: 2,
    dueCards: 6,
    retention: 72,
  },
  "preview-design": {
    materials: 2,
    summarized: 2,
    quizzes: 0,
    dueCards: 0,
    retention: null,
  },
  "preview-personal": {
    materials: 2,
    summarized: 2,
    quizzes: 1,
    dueCards: 0,
    retention: 91,
  },
};

export default async function CampusPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string;
    chrome?: string;
    demo?: string;
    /** Server clock for the home, so a test can fix both sides to one moment. */
    at?: string;
    step?: string;
    sample?: string;
  }>;
}) {
  // Sample data only, so a Vercel preview may show it too. The live site never does.
  if (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview") notFound();
  const params = await searchParams;
  const view = params.view;
  const demo = ["1", "week", "today"].includes(params.demo ?? "");
  const now = params.at ? new Date(params.at) : new Date();
  if (view === "tool-conversations") {
    return (
      <main className="mx-auto max-w-[1120px] px-4 py-7">
        <ToolWorkbench tool="report-structure">
          <h1>리포트 작업 양식</h1>
          <label>
            리포트 주제
            <input />
          </label>
        </ToolWorkbench>
      </main>
    );
  }
  if (view === "calendar")
    return (
      <>
        {params.chrome === "1" && <GlobalTopbar activePath="/dashboard/calendar" />}
        <main data-dashboard-scroll className="dashboard-canvas min-h-screen">
          <div className="mx-auto w-full max-w-[1200px] px-3 pb-6 sm:px-8 sm:pb-40 sm:pt-10 md:px-12">
            <CalendarBoard
              initialDate={kstDateKey(new Date())}
              monthEvents={demo ? calendarDemoEvents() : []}
              upcoming={demo ? calendarDemoEvents().filter((e) => e.kind !== "class") : []}
              courses={[]}
              kindLabel={{
                exam: "시험",
                assignment: "과제",
                presentation: "발표",
                class: "수업",
                etc: "기타",
              }}
            />
          </div>
        </main>
      </>
    );
  if (view === "study-generate")
    return (
      <main className="mx-auto max-w-[800px] px-6 py-12">
        <h1 className="mb-6 text-xl">개발용 시험 범위 연결 확인</h1>
        <GenerateButton
          courseSlug="00000000-0000-4000-8000-000000000010"
          materialId="00000000-0000-4000-8000-000000000020"
          materialTitle="3주차 강의"
          materialType="lecture"
          siblingMaterials={[
            { id: "00000000-0000-4000-8000-000000000021", title: "4주차 강의", type: "lecture" },
          ]}
        />
      </main>
    );
  if (view === "study-result")
    return (
      <main className="mx-auto max-w-[800px] px-6 py-12">
        <h1 className="mb-6 text-xl">개발용 공부 완료 연결 확인</h1>
        <QuizResultView
          title="개발용 개념 점검"
          score={0}
          total={1}
          watermark="개발용 예시 데이터"
          materialId="00000000-0000-4000-8000-000000000020"
          quizId="00000000-0000-4000-8000-000000000030"
          attemptId="00000000-0000-4000-8000-000000000040"
          questions={[
            {
              id: 1,
              kind: "short-answer",
              topic: "스택",
              stem: "스택의 처리 순서는?",
              choices: null,
              answer: "후입선출",
              submitted: "선입선출",
              correct: false,
              explanation: "마지막 입력을 먼저 꺼냅니다.",
              evidence: "스택은 후입선출 구조",
              evidencePage: 1,
            },
          ]}
        />
      </main>
    );
  if (view === "study" || view === "today" || view === "today-filled") {
    return (
      <div className="flex h-screen-safe flex-col overflow-hidden">
        <GlobalTopbar />
        <MobileTopbar />
        <main data-dashboard-scroll className={DASHBOARD_SCROLL}>
          {view === "study" ? (
            <StudyWorkspace
              progress={previewProgress}
              courses={[
                ...courses,
                {
                  id: "preview-legacy",
                  name: "시각문화 읽기",
                  professor: "박교수",
                  color: "#8aa6c1",
                  schedule: null,
                  location: "인문관 405",
                  materialCount: 3,
                  category: "semester",
                  semesterYear: null,
                  semesterTerm: null,
                  credits: null,
                  grade: null,
                },
                {
                  id: "preview-personal",
                  name: "정보처리기사",
                  professor: null,
                  color: "#7aa6d6",
                  schedule: null,
                  location: null,
                  materialCount: 2,
                  category: "personal",
                  semesterYear: null,
                  semesterTerm: null,
                  credits: null,
                  grade: null,
                },
              ]}
              recent={[
                {
                  id: "preview-activity",
                  kind: "summarize",
                  kindLabel: "요약",
                  title: "스택과 큐",
                  detail: "핵심 개념을 다시 살펴보세요",
                  createdAt: "2026-09-10T00:00:00Z",
                  href: "/dashboard/study/자료구조",
                },
              ]}
            />
          ) : view === "today-filled" ? (
            <TodayOverview
              now={new Date("2026-09-10T00:30:00Z")}
              signals={[
                {
                  id: "due:preview-deadline",
                  tone: "urgent",
                  label: "과제 마감",
                  title: "스택 실습 보고서",
                  reason: "D-1, 9월 11일 23:59",
                  evidence: "",
                  href: "/dashboard/study/preview-structures",
                  cta: "과목 자료",
                },
              ]}
              events={[todayDemoEvent]}
            />
          ) : (
            <TodayOverview signals={[]} events={[]} />
          )}
        </main>
        <MobileTabBar />
      </div>
    );
  }
  if (view === "tools") {
    return (
      <div className="flex h-screen-safe flex-col overflow-hidden">
        <GlobalTopbar />
        <MobileTopbar />
        <main data-dashboard-scroll className={DASHBOARD_SCROLL}>
          {await ToolsPage({ searchParams: Promise.resolve({}) })}
        </main>
        <MobileTabBar />
      </div>
    );
  }
  if (view === "paper") {
    return (
      <div className="flex h-screen-safe flex-col overflow-hidden">
        <GlobalTopbar />
        <MobileTopbar />
        <main data-dashboard-scroll className={DASHBOARD_SCROLL}>
          <AppleShell pb="tall">
            <QuizSolver quiz={paperQuiz(params.step, params.sample)} />
          </AppleShell>
        </main>
        <MobileTabBar />
      </div>
    );
  }
  if (view === "quiz" || view === "lectures") {
    return (
      <div className="flex h-screen-safe flex-col overflow-hidden">
        <GlobalTopbar />
        <MobileTopbar />
        <main data-dashboard-scroll className={DASHBOARD_SCROLL}>
          <AppleShell pb="tall">
            {view === "quiz" ? (
              <QuizSolver quiz={demoQuiz} />
            ) : (
              <>
                <LectureRecorder
                  courseId="preview-structures"
                  courseName="자료구조"
                  usage={{ usedMinutes: 42, limitMinutes: 300, remainingMinutes: 258 }}
                  inApp={params.step === "record"}
                  compact={params.step === "list"}
                />
                {params.step === "list" ? (
                  <>
                    <LectureExamPoints
                      courseId="preview-structures"
                      recordings={demoLectureList()}
                    />
                    <LectureList courseId="preview-structures" recordings={demoLectureList()} />
                  </>
                ) : null}
              </>
            )}
          </AppleShell>
        </main>
        <MobileTabBar />
      </div>
    );
  }
  if (view === "lecture") {
    return (
      <div className="flex h-screen-safe flex-col overflow-hidden">
        <GlobalTopbar />
        <MobileTopbar />
        <LectureUploadStrip />
        <main
          data-dashboard-scroll
          className="dashboard-canvas flex-1 overflow-y-auto pb-24 md:pb-0"
        >
          <AppleShell width="wide">
            <LectureView
              course={{ id: "preview-structures", name: "자료구조", color: "#7aa6d6" }}
              initial={demoLecture(
                params.step === "processing" || params.step === "organizing" ? params.step : null,
              )}
              materials={[]}
              quizzes={
                params.step === "wrong"
                  ? [{ id: "preview-quiz", questionCount: 8, attemptCount: 1, wrongCount: 2 }]
                  : []
              }
              notice={null}
            />
          </AppleShell>
        </main>
        <MobileTabBar />
      </div>
    );
  }
  if (view === "course") {
    const materials = [
      ["m1", "04. 트리와 그래프", 32, true, "final"],
      ["m2", "03. 스택과 큐, 데이터가 흐르는 방식", 28, true, "midterm"],
      ["m3", "02. 배열과 연결 리스트", 24, true, "midterm"],
      ["m4", "중간고사 기출문제", 8, true, "midterm"],
    ] as const;
    return (
      <div className="flex h-screen-safe flex-col overflow-hidden">
        <GlobalTopbar />
        <MobileTopbar />
        <main data-dashboard-scroll className={DASHBOARD_SCROLL}>
          <CourseSpace
            course={{
              id: "preview-structures",
              name: "자료구조",
              professor: "김교수",
              color: "#7aa6d6",
              schedule: ["월 09:00-10:30", "수 09:00-10:30"],
              location: "공학관 302",
              termStart: null,
              termEnd: null,
              category: "semester",
              semesterYear: 2026,
              semesterTerm: "fall",
              materials: materials.map(([id, title, pageCount, hasSummary, period], i) => ({
                id,
                title,
                type: id === "m4" ? "exam" : "lecture",
                pageCount,
                uploadedAt: new Date(Date.now() - (i + 1) * 86_400_000).toISOString(),
                hasSummary,
                courseId: "preview-structures",
                period,
                summaryStatus: hasSummary ? "ready" : "unread",
              })),
            }}
            safety={{
              risk: "watch",
              score: 20,
              reasons: ["틀린 문제 3개"],
              nextCritical: null,
              unreadCount: 0,
              unreadMaterials: [],
              wrongCount: 3,
              unconfirmedCount: 0,
            }}
            progress={previewProgress["preview-structures"]}
            period="all"
            moveTargets={[]}
          />
        </main>
        <MobileTabBar />
      </div>
    );
  }
  if (view === "upload") {
    return (
      <main className="mx-auto max-w-[800px] px-6 py-12">
        <h1 className="mb-6 text-xl">개발용 업로드 복구 확인</h1>
        <UploadZone courseId="preview-course" />
      </main>
    );
  }
  if (view === "exam") {
    return (
      <div className="flex h-screen-safe flex-col overflow-hidden">
        <GlobalTopbar />
        <MobileTopbar />
        <main
          data-dashboard-scroll
          className="dashboard-canvas flex-1 overflow-y-auto overscroll-contain"
        >
          <AppleShell>
            <ExamEditor
              courseId="preview-course"
              courseName="운영체제"
              nextExam={{ title: "운영체제 중간고사", dday: 9, when: "12월 14일 10:30" }}
            />
          </AppleShell>
        </main>
        <MobileTabBar />
      </div>
    );
  }
  if (view === "replace") {
    return (
      <main className="mx-auto max-w-[760px] px-6 py-12">
        <h1 className="mb-6 text-xl">개발용 실패 자료 교체 확인</h1>
        <ReplaceFailedMaterial
          materialId="11111111-1111-4111-8111-111111111111"
          courseId="22222222-2222-4222-8222-222222222222"
          courseRouteKey="22222222-2222-4222-8222-222222222222"
          title="운영체제 4주차"
          materialType="lecture"
        />
      </main>
    );
  }
  return (
    <div className="flex h-screen-safe flex-col overflow-hidden">
      <GlobalTopbar />
      <MobileTopbar />
      <main data-dashboard-scroll className={DASHBOARD_SCROLL}>
        <div className={styles.page}>
          <div className={styles.container}>
            {/* Out of sight, so the home is measured at its real height. */}
            <p className="sr-only">개발용 화면 확인, 예시 데이터</p>
            <DashboardClient
              initialNow={now.toISOString()}
              courses={courses}
              progress={previewProgress}
              hasTimetable
              events={
                params.demo === "week" || params.demo === "today"
                  ? homeDemoWeek(now, params.demo === "today")
                  : demo
                    ? homeDemoEvents()
                    : []
              }
              memory={demo ? homeDemoMemory : { courses: [], totalCards: 0, totalDue: 0 }}
            />
          </div>
        </div>
      </main>
      <MobileTabBar />
    </div>
  );
}
