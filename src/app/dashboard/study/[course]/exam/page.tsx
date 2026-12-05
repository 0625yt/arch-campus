import { notFound, redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import { listUpcomingEvents } from "@/lib/data/events";
import { getCourseByRouteKey } from "@/lib/data/materials";
import { dateKeyToDayNumber, kstDateKey, kstParts, kstTimeLabel } from "@/lib/kst";
import styles from "./exam.module.css";
import { ExamEditor, type NextExam } from "./exam-editor";

export const dynamic = "force-dynamic";
export default async function CourseExamPage({ params }: { params: Promise<{ course: string }> }) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const { course: key } = await params;
  const course = await getCourseByRouteKey({ ownerId, key: decodeURIComponent(key) });
  if (!course) notFound();
  const nextExam = await findNextExam(ownerId, course.id);
  return (
    <AppleShell className={styles.page}>
      <ExamEditor courseId={course.id} courseName={course.name} nextExam={nextExam} />
    </AppleShell>
  );
}

/** The course's nearest upcoming exam from the calendar, for the D-day line. */
async function findNextExam(ownerId: string, courseId: string): Promise<NextExam | null> {
  const upcoming = await listUpcomingEvents({ ownerId, limit: 40 }).catch(() => []);
  const exam = upcoming.find((event) => event.kind === "exam" && event.courseId === courseId);
  if (!exam) return null;
  const now = new Date();
  const { month, day } = kstParts(exam.startsAt);
  return {
    title: exam.title,
    dday: Math.max(
      0,
      dateKeyToDayNumber(kstDateKey(exam.startsAt)) - dateKeyToDayNumber(kstDateKey(now)),
    ),
    when: `${month}월 ${day}일${exam.allDay ? "" : ` ${kstTimeLabel(exam.startsAt)}`}`,
  };
}
