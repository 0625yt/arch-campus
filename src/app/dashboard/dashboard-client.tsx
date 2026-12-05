"use client";

import { useEffect, useState } from "react";
import type { GpaSummary } from "@/lib/academic";
import type { EventView } from "@/lib/data/events";
import type { CourseListItem } from "@/lib/data/materials";
import type { SafetySignal } from "@/lib/data/semester-safety";
import { CourseSheet } from "./course-sheet";
import { PhoneToday, PhoneTodayTitle } from "./phone-today";
import { SpineCard } from "./spine-card";
import { TimetableHeading, TimetableHero } from "./timetable-hero";
import { TodaySummary } from "./today-summary";

/**
 * 대시보드 단일 타이머 — NowBanner·TimetableHero·스파인 카드가 같은 "지금"을 공유.
 * 이전엔 now-banner·timetable-hero가 각자 60s setInterval을 돌려 두 개가 어긋날 수 있었음.
 */
function useNow(initialNow: string): Date {
  const [now, setNow] = useState(() => new Date(initialNow));
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function DashboardClient({
  courses,
  hasTimetable,
  studentName,
  signals,
  events,
  initialNow,
  semesterGpa,
  cumulativeGpa,
  semesterLabel,
  currentTerm = true,
  timetableImportHref,
}: {
  courses: CourseListItem[];
  hasTimetable: boolean;
  studentName: string | null;
  signals: SafetySignal[];
  events: EventView[];
  initialNow: string;
  semesterGpa: GpaSummary;
  cumulativeGpa: GpaSummary;
  semesterLabel: string;
  currentTerm?: boolean;
  timetableImportHref?: string;
}) {
  const [openCourse, setOpenCourse] = useState<CourseListItem | null>(null);
  const now = useNow(initialNow);

  return (
    <div className={`flex min-h-0 flex-col ${hasTimetable ? "sm:h-full sm:overflow-hidden" : ""}`}>
      {/* 헤더 + 스파인 카드 = 하나의 그룹. 모바일은 간격을 타이트하게 줄여
          시간표(flex-1)가 화면 대부분을 차지하게 한다(사용자 요청: 시간표 꽉 차게). */}
      <div className="shrink-0">
        {/* Phones lead with today; the semester title, grades and summary cards stay on wider
            screens (grades remain one tap away on the 성적 screen). */}
        <div className="hidden sm:block">
          <TimetableHeading
            courses={courses}
            studentName={studentName}
            semesterGpa={semesterGpa}
            cumulativeGpa={cumulativeGpa}
            semesterLabel={semesterLabel}
          />
          <div className="fade-up fade-up-1 mt-4">
            <TodaySummary signals={signals} events={events} courses={courses} now={now} />
          </div>
        </div>
        {hasTimetable && currentTerm && (
          <div className="fade-up fade-up-1 mt-3 max-sm:mt-0 max-sm:mb-1">
            <div className="mb-3 sm:hidden">
              <PhoneTodayTitle now={now} />
            </div>
            <SpineCard courses={courses} now={now} />
          </div>
        )}
        <div className="fade-up fade-up-1 mt-2">
          <PhoneToday
            courses={courses}
            events={events}
            signals={signals}
            now={now}
            showTitle={!(hasTimetable && currentTerm)}
          />
        </div>
      </div>

      {/* 시간표 — 가로 풀폭. 모바일에서 위/아래 요소가 공간을 다 먹으면 flex-1이 0으로
          짜부라져 "요일 헤더만 보이고 강의 칸이 안 보이던" 버그 → min-h로 바닥을 보장.
          이 최소 높이를 넘으면 page가 스크롤되며 강의 칸은 항상 보인다. */}
      <div
        className={`fade-up fade-up-2 mt-3 flex min-w-0 flex-1 flex-col sm:mt-5 ${hasTimetable ? "min-h-[340px] overflow-hidden sm:min-h-[280px]" : ""}`}
      >
        <TimetableHero
          courses={courses}
          now={now}
          onPickCourse={setOpenCourse}
          currentTerm={currentTerm}
          timetableImportHref={timetableImportHref}
        />
      </div>

      <CourseSheet course={openCourse} onClose={() => setOpenCourse(null)} />
    </div>
  );
}
