import Link from "next/link";
import { redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import { listOrphanMaterials } from "@/lib/data/materials";

const pageSize = 50;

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
  const materials = await listOrphanMaterials({
    ownerId,
    offset: (page - 1) * pageSize,
    limit: pageSize + 1,
  });
  return (
    <AppleShell width="wide" className="space-y-4 py-6">
      <Link
        href="/dashboard/study"
        className="inline-flex min-h-11 items-center text-sm text-fg-muted"
      >
        ← 공부
      </Link>
      <h1 className="text-2xl font-semibold text-fg">과목 미분류 자료</h1>
      {materials.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">
          {materials.slice(0, pageSize).map((item) => (
            <li key={item.id}>
              <Link
                className="flex min-h-11 flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm text-fg hover:bg-surface-strong"
                href={`/dashboard/study/unassigned/${item.id}`}
              >
                <span className="min-w-0 break-words">{item.title}</span>
                {item.hasSummary && <span className="text-xs text-fg-muted">요약 완료</span>}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-fg-muted">이 페이지에 표시할 자료가 없어요.</p>
      )}
      {(page > 1 || materials.length > pageSize) && (
        <nav className="flex gap-4 text-sm text-fg" aria-label="자료 페이지">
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
