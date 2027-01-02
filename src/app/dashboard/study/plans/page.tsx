import { redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { BackLink, PageHeader } from "@/components/page-header";
import { StudyWorkspacePanel } from "@/components/study-workspace";
import { tryGetOwnerId } from "@/lib/auth";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function StudyPlansPage({
  searchParams,
}: {
  searchParams: Promise<{ exam?: string }>;
}) {
  if (!(await tryGetOwnerId())) redirect("/login");
  const exam = (await searchParams).exam;
  return (
    <AppleShell>
      <header className="mb-6">
        <BackLink href="/dashboard/study" label="공부" />
        <PageHeader
          className="mt-3"
          title="시험 준비실"
          description="시험 범위와 자료를 묶고 오늘 할 수 있는 만큼만 공부해요. 미룬 내용은 다음 계획으로 이어져요"
        />
      </header>
      <StudyWorkspacePanel initialExamId={exam && UUID.test(exam) ? exam : null} />
    </AppleShell>
  );
}
