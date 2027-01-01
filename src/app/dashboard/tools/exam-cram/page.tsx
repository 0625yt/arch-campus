import { redirect } from "next/navigation";
import { AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { ToolHead } from "@/components/tool-form";
import { currentTermFirst } from "@/lib/academic";
import { tryGetOwnerId } from "@/lib/auth";
import { listUpcomingEvents } from "@/lib/data/events";
import { listToolCourses, listToolMaterials } from "@/lib/data/tool-inputs";
import { dateKeyToDayNumber, kstDateKey } from "@/lib/kst";
import { ToolWorkbench } from "../tool-workbench";
import { type CourseOption, ExamCramWizard, type UpcomingExam } from "./wizard";

export const dynamic = "force-dynamic";

export default async function ExamCramPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const [coursesRaw, materials, upcoming] = await Promise.all([
    listToolCourses(ownerId),
    listToolMaterials(ownerId, { withTextOnly: false }),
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

  const courses: CourseOption[] = currentTermFirst(coursesRaw).map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color,
  }));

  return (
    <AppleShell width="wide">
      <AppleHeroTopBar back={{ href: "/dashboard/tools", label: "도구" }} />
      <ToolWorkbench tool="exam-cram" materials={materials}>
        <ToolHead
          tool="exam-cram"
          title="벼락치기 학습 계획"
          sub="남은 시간에 맞춰 공부 순서와 점검 질문을 정리해요"
        />
        <div className="fade-up">
          <ExamCramWizard
            courses={courses}
            materials={materials}
            upcomingExams={upcomingExams}
            ownerId={ownerId}
          />
        </div>
      </ToolWorkbench>
    </AppleShell>
  );
}
