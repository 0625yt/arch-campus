import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { PageHeader } from "@/components/page-header";
import { tryGetOwnerId } from "@/lib/auth";
import { listCoursesWithMaterialCount, listOrphanMaterials } from "@/lib/data/materials";
import { MaterialActionsMenu } from "../[course]/material-actions-menu";
import { UploadZone } from "../[course]/upload-zone";

const pageSize = 50;

const dateLabel = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
});

/**
 * Materials with no course, and the way in for a first upload: a new student can study a
 * file before making any course, then move it into one later from each row's menu.
 */
export default async function UnassignedMaterialsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const page = Math.min(
    2000,
    Math.max(1, Number.parseInt((await searchParams).page ?? "", 10) || 1),
  );
  const [materials, courses] = await Promise.all([
    listOrphanMaterials({
      ownerId,
      offset: (page - 1) * pageSize,
      limit: pageSize + 1,
    }),
    listCoursesWithMaterialCount({ ownerId }),
  ]);
  const moveTargets = courses.map((course) => ({ id: course.id, name: course.name }));

  return (
    <AppleShell width="wide" className="py-6">
      <Link
        href="/dashboard/study"
        className="inline-flex min-h-11 items-center text-sm text-fg-muted hover:text-fg"
      >
        ← 공부
      </Link>
      <PageHeader
        className="mt-2"
        title="과목 없이 올리기"
        description={
          courses.length
            ? "아직 과목을 정하지 않은 자료예요. 올리면 바로 요약하고, 자료마다 오른쪽 메뉴에서 과목으로 옮길 수 있어요."
            : "과목을 만들기 전에도 강의자료를 올리면 바로 요약해요. 시간표를 등록하면 나중에 과목으로 옮길 수 있어요."
        }
      />

      {page === 1 && (
        <section id="upload-zone" aria-label="자료 올리기" className="mt-6 scroll-mt-20">
          <UploadZone courseId={null} />
        </section>
      )}

      <section className="mt-8" aria-labelledby="unassigned-list">
        <h2 id="unassigned-list" className="px-1 text-[18px] wght-600 text-fg">
          올린 자료
        </h2>
        {materials.length ? (
          <ul className="glass-card home-glass mt-3 divide-y divide-line rounded-[22px]">
            {materials.slice(0, pageSize).map((item) => (
              <li key={item.id} className="flex items-center gap-1 pr-2">
                <Link
                  className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-fg"
                  href={`/dashboard/study/unassigned/${item.id}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[15px] wght-600">{item.title}</span>
                    <span className="mt-0.5 block text-xs text-fg-muted">
                      {dateLabel.format(new Date(item.uploadedAt))}
                      {item.hasSummary ? " · 요약 완료" : " · 요약 전"}
                    </span>
                  </span>
                  <ChevronRight aria-hidden size={17} className="shrink-0 text-fg-muted" />
                </Link>
                <MaterialActionsMenu
                  materialId={item.id}
                  initialTitle={item.title}
                  currentCourseId={null}
                  courses={moveTargets}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 px-1 text-sm text-fg-muted">
            {page === 1 ? "아직 올린 자료가 없어요." : "이 페이지에 표시할 자료가 없어요."}
          </p>
        )}
      </section>

      {(page > 1 || materials.length > pageSize) && (
        <nav className="mt-4 flex gap-4 text-sm text-fg" aria-label="자료 페이지">
          {page > 1 && (
            <Link href={`?page=${page - 1}`} className="inline-flex min-h-11 items-center">
              이전 페이지
            </Link>
          )}
          {materials.length > pageSize && (
            <Link href={`?page=${page + 1}`} className="inline-flex min-h-11 items-center">
              다음 페이지
            </Link>
          )}
        </nav>
      )}
    </AppleShell>
  );
}
