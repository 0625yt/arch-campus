import { redirect } from "next/navigation";
import { AppleHero, AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import { listUpcomingEvents } from "@/lib/data/events";
import { dateKeyToDayNumber, kstDateKey } from "@/lib/kst";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { ToolWorkbench } from "../tool-workbench";
import {
  type CourseOption,
  ExamCramWizard,
  type MaterialOption,
  type UpcomingExam,
} from "./wizard";

export const dynamic = "force-dynamic";

export default async function ExamCramPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const admin = getAdminSupabase();
  const [{ data: coursesRaw }, { data: materialsRaw }, upcoming] = await Promise.all([
    admin
      .from("courses")
      .select("id, name, color")
      .eq("owner_id", ownerId)
      .eq("archived", false)
      .order("name"),
    admin
      .from("materials")
      .select("id, title, type, course_id, page_count, uploaded_at")
      .eq("owner_id", ownerId)
      .order("uploaded_at", { ascending: false })
      .limit(80),
    listUpcomingEvents({ ownerId, limit: 40 }).catch(() => []),
  ]);
  const todayNumber = dateKeyToDayNumber(kstDateKey(new Date()));
  const upcomingExams: UpcomingExam[] = [];
  for (const event of upcoming) {
    if (event.kind !== "exam" || !event.courseId) continue;
    if (upcomingExams.some((exam) => exam.courseId === event.courseId)) continue;
    upcomingExams.push({
      courseId: event.courseId,
      title: event.title,
      dday: Math.max(0, dateKeyToDayNumber(kstDateKey(event.startsAt)) - todayNumber),
    });
  }

  const courses: CourseOption[] = (coursesRaw ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color,
  }));
  const materials: MaterialOption[] = (materialsRaw ?? []).map((m) => ({
    id: m.id,
    title: m.title,
    type: m.type,
    courseId: m.course_id,
    pageCount: m.page_count,
  }));

  return (
    <AppleShell width="wide">
      <AppleHeroTopBar back={{ href: "/dashboard/tools", label: "도구" }} chip="시험 · 3단계" />
      <ToolWorkbench tool="exam-cram" materials={materials}>
        <AppleHero
          eyebrow="시험 벼락치기"
          eyebrowColor="var(--color-urgent)"
          title="남은 시간을"
          titleMuted="한 블록씩"
          sub="자료에서 단원 우선순위 · 시간 블록 · 자기 점검 질문까지. 평균 1분 안쪽."
        />
        <div className="mt-6 fade-up fade-up-3 sm:mt-8">
          <ExamCramWizard courses={courses} materials={materials} upcomingExams={upcomingExams} />
        </div>
      </ToolWorkbench>
    </AppleShell>
  );
}
