import { ArrowRight, FileText, MessageSquareText, Presentation } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AppleShell } from "@/components/apple-shell";
import { TOOL_CATALOG } from "./tool-catalog";
import { ToolsRecent } from "./tools-recent";

const filters = ["전체", "과제", "발표", "시험"] as const;
type Filter = (typeof filters)[number];

const featured = [
  {
    href: "/dashboard/tools/assignment",
    label: "PDF로 과제 조건 확인",
    detail: "과제 안내에서 제출 조건을 읽고 Word·PPT 초안까지 준비해요.",
    outcome: "제출 조건표 · DOCX / PPTX",
    Icon: FileText,
  },
  {
    href: "/dashboard/tools/assignment-chat",
    label: "내 초안·과제 질문 검토",
    detail: "막힌 부분을 질문하고 참고 PDF와 함께 초안을 검토해요.",
    outcome: "단계별 안내 · 체크리스트 · 비교표",
    Icon: MessageSquareText,
  },
  {
    href: "/dashboard/tools/presentation",
    label: "발표 구조와 대본 준비",
    detail: "편집할 수 있는 PPTX, 발표 대본과 예상 질문을 받아요.",
    outcome: "PPTX · 발표자 노트 · 예상 질문",
    Icon: Presentation,
  },
] as const;

export default async function ToolsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string | string[]; q?: string | string[] }>;
}) {
  const { filter, q } = await searchParams;
  const selected: Filter = filters.find((option) => option === filter) ?? "전체";
  const all = selected === "전체";
  const query = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const terms = query.toLocaleLowerCase("ko").split(/\s+/u).filter(Boolean);
  const showFeatured = all && !query;
  const tools = TOOL_CATALOG.filter((tool) => {
    if (!all && tool.category !== selected) return false;
    if (showFeatured && featured.some(({ href }) => href === tool.href)) return false;
    const searchText = [tool.title, tool.output, tool.keywords].join(" ").toLocaleLowerCase("ko");
    return terms.every((term) => searchText.includes(term));
  });

  function catalogUrl(category: Filter, search: string) {
    const params = new URLSearchParams();
    if (category !== "전체") params.set("filter", category);
    if (search) params.set("q", search);
    return params.size ? `/dashboard/tools?${params}` : "/dashboard/tools";
  }

  return (
    <AppleShell>
      <header className="flex items-start justify-between gap-4 border-b border-line pb-5">
        <div className="min-w-0">
          <h1 className="text-[29px] leading-tight wght-700 tracking-tight text-fg sm:text-[36px]">
            도구
          </h1>
          <p className="mt-2 break-keep text-sm leading-relaxed text-fg-muted">
            과제 조건을 확인하고 내 자료와 생각을 연결해, 필요한 결과물로 정리해요.
          </p>
        </div>
        <Link
          href="/dashboard/chat"
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[8px] border border-line bg-surface px-3 text-sm wght-560 text-fg hover:border-line-strong hover:bg-surface-strong"
        >
          <MessageSquareText aria-hidden size={15} strokeWidth={1.8} />
          AI 코치
        </Link>
      </header>

      {showFeatured && (
        <Suspense fallback={null}>
          <ToolsRecent />
        </Suspense>
      )}

      <section className="mt-6 sm:mt-8" aria-labelledby="tools-catalog-title">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 id="tools-catalog-title" className="text-lg wght-700 tracking-tight text-fg">
            작업 선택
          </h2>
          <nav aria-label="도구 분류">
            <ul className="flex flex-wrap gap-1">
              {filters.map((option) => (
                <li key={option}>
                  <Link
                    href={catalogUrl(option, query)}
                    scroll={false}
                    aria-current={selected === option ? "page" : undefined}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[8px] px-3 text-sm wght-560 text-fg-muted transition-colors hover:bg-surface-strong hover:text-fg aria-[current=page]:bg-[var(--color-apple-action-soft)] aria-[current=page]:text-accent"
                  >
                    {option}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <search aria-label="도구 찾기">
          <form
            action="/dashboard/tools"
            method="get"
            className="mt-3 flex flex-wrap items-center gap-2"
          >
            {!all && <input type="hidden" name="filter" value={selected} />}
            <input
              key={query}
              type="search"
              name="q"
              aria-label="도구 검색"
              defaultValue={query}
              maxLength={100}
              placeholder="도구 이름이나 작업으로 검색"
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent"
            />
            <button
              type="submit"
              className="min-h-11 rounded-lg border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-strong"
            >
              검색
            </button>
            {query && (
              <Link href={catalogUrl(selected, "")} className="px-2 py-3 text-sm text-accent">
                검색 지우기
              </Link>
            )}
          </form>
        </search>

        {query && (
          <p className="mt-3 text-sm text-fg-muted">
            {tools.length
              ? `검색 결과 ${tools.length}개`
              : "이 분류에 검색어와 일치하는 도구가 없어요."}
          </p>
        )}

        {showFeatured && (
          <ul className="mt-3 grid gap-2.5 md:grid-cols-3" aria-label="추천 작업">
            {featured.map(({ href, label, detail, outcome, Icon }) => (
              <li key={href} className="min-w-0">
                <Link
                  href={href}
                  aria-label={label}
                  className="group relative grid h-full min-h-[82px] grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-[12px] border border-line bg-bg p-3.5 motion-safe:transition-colors hover:border-line-strong hover:bg-surface md:auto-rows-min md:grid-cols-[minmax(0,1fr)_auto] md:gap-y-3 md:p-4"
                >
                  <span className="grid h-9 w-9 place-items-center rounded-[8px] bg-[var(--color-apple-action-soft)] text-accent md:col-start-1">
                    <Icon aria-hidden size={18} strokeWidth={1.75} />
                  </span>
                  <div className="min-w-0 self-center md:col-span-2 md:row-start-2">
                    <p className="break-keep text-[15px] leading-snug wght-700 text-fg">{label}</p>
                    <p className="mt-1 break-keep text-[13px] leading-relaxed text-fg-muted">
                      {detail}
                    </p>
                    <p className="mt-3 break-keep border-t border-line pt-2 text-xs wght-620 text-accent">
                      {outcome}
                    </p>
                  </div>
                  <ArrowRight
                    aria-hidden
                    size={17}
                    strokeWidth={1.7}
                    className="mt-2 text-fg-muted group-hover:text-accent md:col-start-2 md:row-start-1"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}

        {tools.length > 0 && (
          <ul
            className="mt-4 grid overflow-hidden rounded-[12px] border border-line bg-bg sm:grid-cols-2"
            aria-label={query ? "도구 검색 결과" : all ? "그 밖의 도구" : `${selected} 도구`}
          >
            {tools.map((tool) => (
              <li
                key={tool.href}
                className="min-w-0 border-b border-line last:border-b-0 sm:odd:border-r sm:[&:last-child:nth-child(odd)]:col-span-2 sm:[&:last-child:nth-child(odd)]:border-r-0 sm:[&:nth-last-child(2):nth-child(odd)]:border-b-0"
              >
                <Link
                  href={tool.href}
                  aria-label={tool.title}
                  className="group flex min-h-[68px] items-center justify-between gap-3 px-4 py-3 motion-safe:transition-colors hover:bg-surface-strong focus-visible:outline-offset-[-3px]"
                >
                  <span className="min-w-0">
                    <span className="block break-keep text-[14px] leading-snug wght-700 text-fg">
                      {tool.title}
                    </span>
                    <span className="mt-1 block break-keep text-[13px] leading-relaxed text-fg-muted">
                      {tool.output}
                    </span>
                  </span>
                  <ArrowRight
                    aria-hidden
                    size={16}
                    strokeWidth={1.7}
                    className="shrink-0 text-fg-muted group-hover:text-accent"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppleShell>
  );
}
