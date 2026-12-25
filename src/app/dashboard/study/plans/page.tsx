import Link from "next/link";
import { redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { PageHeader } from "@/components/page-header";
import { StudyWorkspacePanel } from "@/components/study-workspace";
import { tryGetOwnerId } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function StudyPlansPage() {
  if (!(await tryGetOwnerId())) redirect("/login");
  return (
    <AppleShell>
      <header className="mb-6">
        <Link href="/dashboard/today" className="text-[15px] text-sub">
          오늘의 공부
        </Link>
        <PageHeader
          className="mt-3"
          title="시험 준비실"
          description="시험 범위와 자료를 묶고 오늘 할 수 있는 만큼만 공부해요. 미룬 내용은 다음 계획으로 이어져요"
        />
      </header>
      <StudyWorkspacePanel />
    </AppleShell>
  );
}
