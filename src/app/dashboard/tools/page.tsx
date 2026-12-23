import {
  ArrowRight,
  BookOpenText,
  CalendarCheck,
  FileCheck2,
  FileText,
  ListChecks,
  ListTree,
  type LucideIcon,
  MessageSquareText,
  PencilLine,
  Presentation,
  RotateCcw,
  SlidersHorizontal,
  Timer,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AppleShell } from "@/components/apple-shell";
import { PageHeader } from "@/components/page-header";
import { TOOL_CATALOG } from "./tool-catalog";
import { ToolsRecent } from "./tools-recent";

const filters = ["전체", "과제", "발표", "시험"] as const;
type Filter = (typeof filters)[number];

type Tool = (typeof TOOL_CATALOG)[number];

/** The start card already leads here, so the grouped list leaves it out. */
const START_HREF = "/dashboard/tools/assignment";

const icons: Record<Tool["href"], LucideIcon> = {
  "/dashboard/tools/assignment": FileText,
  "/dashboard/tools/assignment-chat": MessageSquareText,
  "/dashboard/tools/report-checklist": ListChecks,
  "/dashboard/tools/report-structure": ListTree,
  "/dashboard/tools/book-review": BookOpenText,
  "/dashboard/tools/submission-review": FileCheck2,
  "/dashboard/tools/presentation": Presentation,
  "/dashboard/study/plans": CalendarCheck,
  "/dashboard/study": PencilLine,
  "/dashboard/review": RotateCcw,
  "/dashboard/tools/exam-cram": Timer,
  "/dashboard/tools/custom": SlidersHorizontal,
};

/** Grouped by what the student is preparing, each in the order the work happens. */
const groups: ReadonlyArray<{ title: string; hrefs: ReadonlyArray<Tool["href"]> }> = [
  {
    title: "과제 쓰기",
    hrefs: [
      "/dashboard/tools/report-checklist",
      "/dashboard/tools/report-structure",
      "/dashboard/tools/book-review",
      "/dashboard/tools/assignment-chat",
      "/dashboard/tools/submission-review",
    ],
  },
  { title: "발표 준비", hrefs: ["/dashboard/tools/presentation"] },
  {
    title: "시험 공부",
    hrefs: [
      "/dashboard/study/plans",
      "/dashboard/study",
      "/dashboard/review",
      "/dashboard/tools/exam-cram",
    ],
  },
  { title: "내가 만든 도구", hrefs: ["/dashboard/tools/custom"] },
];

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
  const grouped = all && !query;
  const tools = TOOL_CATALOG.filter((tool) => {
    if (!all && tool.category !== selected) return false;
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

      {grouped && (
        <section
          aria-labelledby="tools-hero-title"
          className="glass-card home-glass mt-5 rounded-[28px] px-5 pb-5 pt-5 sm:mt-6 sm:px-7 sm:pb-6 sm:pt-6"
        >
          <h2
            id="tools-hero-title"
            className="break-keep text-[22px] leading-[1.3] wght-600 tracking-[-0.025em] text-fg sm:text-[28px]"
          >
            과제 안내를 넣으면 제출 조건을 표로 정리해요
          </h2>
          <p className="mt-1.5 break-keep text-[14px] leading-relaxed text-fg-muted">
            마감, 분량, 형식, 감점 조건을 정리하고 Word나 PPT 초안까지 이어서 준비해요
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link
              href={START_HREF}
              className="inline-flex min-h-[46px] items-center gap-1 rounded-full bg-accent pl-5 pr-4 text-[15px] wght-600 text-on-accent hover:opacity-90"
            >
              과제 공지 넣기 <ArrowRight aria-hidden size={16} />
            </Link>
          </div>
        </section>
      )}

      {grouped && (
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
                        ? "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-fg px-4 text-[14px] wght-600 text-bg"
                        : "glass-card home-glass inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-4 text-[14px] wght-500 text-fg-muted transition-colors hover:text-fg"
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

        {grouped ? (
          <div className="mt-5 grid items-start gap-x-5 gap-y-6 lg:grid-cols-2">
            {[groups.slice(0, 2), groups.slice(2)].map((column) => (
              <div key={column[0].title} className="grid min-w-0 gap-y-6">
                {column.map(({ title, hrefs }) => (
                  <div key={title}>
                    <h3 className="px-1 text-[16px] wght-600 text-fg">{title}</h3>
                    <ToolList
                      label={title}
                      tools={hrefs.flatMap((href) => TOOL_CATALOG.filter((t) => t.href === href))}
                    />
                  </div>
                ))}
              </div>
            ))}
          </div>
        ) : (
          tools.length > 0 && (
            <ToolList label={query ? "도구 검색 결과" : `${selected} 도구`} tools={tools} />
          )
        )}
      </section>
    </AppleShell>
  );
}

function ToolList({ label, tools }: { label: string; tools: ReadonlyArray<Tool> }) {
  return (
    <ul
      aria-label={label}
      className="glass-card home-glass mt-2.5 divide-y divide-line overflow-hidden rounded-[24px]"
    >
      {tools.map((tool) => {
        const Icon = icons[tool.href];
        return (
          <li key={tool.href}>
            <Link
              href={tool.href}
              aria-label={tool.title}
              className="group flex min-h-[68px] items-center gap-3 px-4 py-3 motion-safe:transition-colors hover:bg-surface-strong focus-visible:outline-offset-[-3px]"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-[13px] bg-[var(--color-accent-soft)] text-accent">
                <Icon aria-hidden size={18} strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-keep text-[16px] leading-snug wght-600 text-fg">
                  {tool.title}
                </span>
                <span className="mt-0.5 block break-keep text-[13px] leading-normal text-fg-muted">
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
        );
      })}
    </ul>
  );
}
