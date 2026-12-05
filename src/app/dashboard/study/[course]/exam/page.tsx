import { notFound, redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import { getCourseByRouteKey } from "@/lib/data/materials";
import styles from "./exam.module.css";
import { ExamEditor } from "./exam-editor";

export const dynamic = "force-dynamic";
export default async function CourseExamPage({ params }: { params: Promise<{ course: string }> }) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const { course: key } = await params;
  const course = await getCourseByRouteKey({ ownerId, key: decodeURIComponent(key) });
  if (!course) notFound();
  return (
    <AppleShell className={styles.page}>
      <ExamEditor courseId={course.id} courseName={course.name} />
    </AppleShell>
  );
}
