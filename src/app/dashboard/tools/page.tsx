import { ArrowRight, FileText, MessageSquareText, Presentation } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AppleShell } from "@/components/apple-shell";
import { PageHeader } from "@/components/page-header";
import { StepRail } from "@/components/step-rail";
import { TOOL_CATALOG } from "./tool-catalog";
import { ToolsRecent } from "./tools-recent";

const filters = ["전체", "과제", "발표", "시험"] as const;
type Filter = (typeof filters)[number];

const featured = [
  {
    href: "/dashboard/tools/assignment",
    label: "PDF로 과제 조건 확인",
    detail: "과제 안내에서 제출 조건을 읽고 Word·PPT 초안까지 준비해요.",
    outcome: "제출 조건표, DOCX와 PPTX",
    Icon: FileText,
  },
  {
    href: "/dashboard/tools/assignment-chat",
    label: "내 초안·과제 질문 검토",
    detail: "막힌 부분을 질문하고 참고 PDF와 함께 초안을 검토해요.",
    outcome: "단계별 안내, 체크리스트, 비교표",
    Icon: MessageSquareText,
  },
  {
    href: "/dashboard/tools/presentation",
    label: "발표 구조와 대본 준비",
    detail: "편집할 수 있는 PPTX, 발표 대본과 예상 질문을 받아요.",
    outcome: "PPTX, 발표자 노트, 예상 질문",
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
    <AppleShell width="wide">
      <PageHeader
        eyebrow="과제, 발표, 시험 준비를 결과물까지"
        title="도구"
        actions={
          <Link
            href="/dashboard/chat"
            className="glass-card home-glass inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-[14px] wght-600 text-fg"
          >
            <MessageSquareText aria-hidden size={15} strokeWidth={1.8} />
            AI 코치
          </Link>
        }
      />

      {showFeatured && (
        <section
          aria-labelledby="tools-hero-title"
          className="glass-card home-glass mt-5 rounded-[28px] px-5 pb-5 pt-5 sm:mt-6 sm:px-7 sm:pb-6 sm:pt-6"
        >
          <p className="text-[14px] wght-600 text-accent">공지 넣으면 조건표</p>
          <h2
            id="tools-hero-title"
            className="mt-1 break-keep text-[22px] leading-[1.3] wght-600 tracking-[-0.025em] text-fg sm:text-[28px]"
          >
            과제 안내를 넣으면 제출 조건을 표로 정리해요
          </h2>
          <p className="mt-1.5 break-keep text-[14px] leading-relaxed text-fg-muted">
            마감, 분량, 형식, 감점 조건을 놓치지 않게 정리하고 Word나 PPT 초안까지 이어서 준비해요
          </p>
          <div className="mt-5 max-w-[520px]" aria-hidden="true">
            <StepRail
              label="과제 조건 확인 순서"
              steps={[
                { label: "공지 넣기", state: "now" },
                { label: "조건표", state: "todo" },
                { label: "초안", state: "todo" },
              ]}
            />
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link
              href="/dashboard/tools/assignment"
              className="inline-flex min-h-[46px] items-center gap-1 rounded-full bg-accent pl-5 pr-4 text-[15px] wght-600 text-on-accent hover:opacity-90"
            >
              과제 공지 넣기 <ArrowRight aria-hidden size={16} />
            </Link>
          </div>
        </section>
      )}

      {showFeatured && (
        <Suspense fallback={null}>
          <ToolsRecent />
        </Suspense>
      )}

      <section className="mt-6 sm:mt-8" aria-labelledby="tools-catalog-title">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 id="tools-catalog-title" className="px-1 text-[20px] wght-600 tracking-tight text-fg">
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
                    className={
                      selected === option
                        ? "inline-flex min-h-9 min-w-11 items-center justify-center rounded-full bg-fg px-4 text-[14px] wght-600 text-bg"
                        : "glass-card home-glass inline-flex min-h-9 min-w-11 items-center justify-center rounded-full px-4 text-[14px] wght-500 text-fg-muted transition-colors hover:text-fg"
                    }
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
              className="glass-card home-glass min-h-[46px] min-w-0 flex-1 rounded-full px-4 text-[15px] focus-visible:ring-2 focus-visible:ring-accent"
            />
            <button
              type="submit"
              className="glass-card home-glass min-h-[46px] rounded-full px-5 text-[14px] wght-600 text-fg"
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
          <ul className="mt-3 grid gap-3 md:grid-cols-2" aria-label="추천 작업">
            {featured.slice(1).map(({ href, label, detail, outcome, Icon }) => (
              <li key={href} className="min-w-0">
                <Link
                  href={href}
                  aria-label={label}
                  className="glass-card home-glass group relative grid h-full min-h-[82px] grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-[24px] p-4 md:p-5"
                >
                  <span className="grid h-10 w-10 place-items-center rounded-[13px] bg-[var(--color-accent-soft)] text-accent">
                    <Icon aria-hidden size={18} strokeWidth={1.75} />
                  </span>
                  <div className="min-w-0 self-center">
                    <p className="break-keep text-[16px] leading-snug wght-600 text-fg">{label}</p>
                    <p className="mt-1 break-keep text-[13px] leading-relaxed text-fg-muted">
                      {detail}
                    </p>
                    <p className="mt-2 break-keep text-[13px] wght-600 text-accent">{outcome}</p>
                  </div>
                  <ArrowRight
                    aria-hidden
                    size={17}
                    strokeWidth={1.7}
                    className="mt-2.5 text-fg-muted group-hover:text-accent"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}

        {tools.length > 0 && (
          <ul
            className="glass-card home-glass mt-4 grid overflow-hidden rounded-[24px] sm:grid-cols-2"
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
                    <span className="block break-keep text-[15px] leading-snug wght-600 text-fg">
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
