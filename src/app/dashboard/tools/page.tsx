import {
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
import { Chevron, GlyphTile } from "@/components/group";
import ui from "@/components/group.module.css";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";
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
            className="glass-card inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-[14px] wght-600 text-fg"
          >
            <MessageSquareText aria-hidden size={15} strokeWidth={1.8} />
            AI 코치
          </Link>
        }
      />

      {grouped && (
        <section aria-labelledby="tools-hero-title" className={cn(ui.panel, "mt-5")}>
          <div className={ui.panelHead}>
            <GlyphTile large>
              <FileText size={21} strokeWidth={2} />
            </GlyphTile>
            <div className="min-w-0">
              <h2 id="tools-hero-title" className={ui.panelTitle}>
                과제 공지 정리
              </h2>
              <p className={ui.panelSub}>마감, 분량, 감점 조건을 표로 정리해요</p>
            </div>
          </div>
          <div className={ui.actions}>
            <Link href={START_HREF} className={ui.primary}>
              과제 공지 넣기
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
          <h2 id="tools-catalog-title" className="sr-only">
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
                        : "glass-card inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-4 text-[14px] wght-500 text-fg-muted transition-colors hover:text-fg"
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
              className="glass-card min-h-[46px] min-w-0 flex-1 rounded-full px-4 text-[15px] focus-visible:ring-2 focus-visible:ring-accent"
            />
            <button
              type="submit"
              className="glass-card min-h-[46px] rounded-full px-5 text-[14px] wght-600 text-fg"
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
          <div className="mt-5 grid items-start gap-x-8 gap-y-6 lg:grid-cols-2">
            {[groups.slice(0, 2), groups.slice(2)].map((column) => (
              <div key={column[0].title} className="grid min-w-0 gap-y-6">
                {column.map(({ title, hrefs }) => (
                  <div key={title}>
                    <div className={ui.caption}>
                      <h3>{title}</h3>
                    </div>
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
            <div className="mt-5">
              <ToolList label={query ? "도구 검색 결과" : `${selected} 도구`} tools={tools} />
            </div>
          )
        )}
      </section>
    </AppleShell>
  );
}

function ToolList({ label, tools }: { label: string; tools: ReadonlyArray<Tool> }) {
  return (
    <ul aria-label={label} className={ui.group}>
      {tools.map((tool) => {
        const Icon = icons[tool.href];
        return (
          <li key={tool.href}>
            <Link href={tool.href} aria-label={tool.title} className={ui.row}>
              <GlyphTile>
                <Icon size={18} strokeWidth={2} />
              </GlyphTile>
              <span className="min-w-0">
                <span className={ui.rowTitle}>{tool.title}</span>
                <span className={ui.rowSub}>{tool.output}</span>
              </span>
              <span className={ui.rowEnd}>
                <Chevron />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
