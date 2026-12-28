import { MessageSquareText, Search } from "lucide-react";
import Link from "next/link";
import { type CSSProperties, Suspense } from "react";
import { AppleShell } from "@/components/apple-shell";
import { Chevron } from "@/components/group";
import ui from "@/components/group.module.css";
import { PageHeader } from "@/components/page-header";
import { archButton, archFull } from "@/lib/course-arch";
import { cn } from "@/lib/utils";
import { TOOL_CATALOG } from "./tool-catalog";
import styles from "./tools.module.css";
import { ToolsRecent } from "./tools-recent";

const filters = ["전체", "과제", "발표", "시험"] as const;
type Filter = (typeof filters)[number];

type Tool = (typeof TOOL_CATALOG)[number];

/** The hero already leads here, so the groups leave it out. */
const START_HREF = "/dashboard/tools/assignment";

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

  const finder = (
    <section className={grouped ? "mt-10" : "mt-3"} aria-label="도구 찾기">
      <nav aria-label="도구 분류">
        <ul className={styles.filters}>
          {filters.map((option) => (
            <li key={option}>
              <Link
                href={catalogUrl(option, query)}
                scroll={false}
                aria-current={selected === option ? "page" : undefined}
              >
                {option}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <search aria-label="도구 찾기">
        <form action="/dashboard/tools" method="get" className={styles.search}>
          {!all && <input type="hidden" name="filter" value={selected} />}
          <input
            key={query}
            type="search"
            name="q"
            aria-label="도구 검색"
            defaultValue={query}
            maxLength={100}
            placeholder="도구 이름이나 작업으로 검색"
          />
          <button type="submit" aria-label="검색">
            <Search size={19} strokeWidth={2} aria-hidden />
          </button>
        </form>
      </search>
      {query && (
        <p className="mt-3 flex flex-wrap items-center justify-center gap-x-3 text-sm text-fg-muted">
          {tools.length
            ? `검색 결과 ${tools.length}개`
            : "이 분류에 검색어와 일치하는 도구가 없어요."}
          <Link href={catalogUrl(selected, "")} className="py-3 wght-560 text-fg">
            검색 지우기
          </Link>
        </p>
      )}
    </section>
  );

  return (
    <AppleShell width="wide">
      <PageHeader
        title="도구"
        actions={
          <Link href="/dashboard/chat" className={ui.quiet}>
            <MessageSquareText aria-hidden size={18} strokeWidth={2} />
            AI 코치
          </Link>
        }
      />

      {grouped ? (
        <>
          <section aria-labelledby="tools-hero-title" className={styles.hero}>
            <ToolObject href={START_HREF} className={styles.heroObject} />
            <h2 id="tools-hero-title">과제 도우미</h2>
            <p>공지의 마감, 분량, 감점 조건을 표로 정리해요</p>
            <Link
              href={START_HREF}
              className={cn(ui.stone, styles.go)}
              style={archButton("blue") as CSSProperties}
            >
              과제 공지 넣기
            </Link>
          </section>
          <Suspense fallback={null}>
            <ToolsRecent />
          </Suspense>
          <div className={styles.groups}>
            {groups.map(({ title, hrefs }) => (
              <section key={title} aria-label={title}>
                <h2>{title}</h2>
                <ul>
                  {hrefs.map((href) => (
                    <li key={href}>
                      <Link href={href} title={toolAt(href)?.output}>
                        <ToolObject href={href} className={styles.object} />
                        {toolAt(href)?.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          {finder}
        </>
      ) : (
        <>
          {finder}
          {tools.length > 0 && (
            <div className="mt-5">
              <ToolList label={query ? "도구 검색 결과" : `${selected} 도구`} tools={tools} />
            </div>
          )}
        </>
      )}
    </AppleShell>
  );
}

const toolAt = (href: Tool["href"]) => TOOL_CATALOG.find((tool) => tool.href === href);

/** Every tool is a thing on the table. Making and reviewing questions are the arch itself. */
const objects: Partial<Record<Tool["href"], string>> = {
  "/dashboard/study": archFull("pink"),
  "/dashboard/review": archFull("pink", false, true),
};

function ToolObject({ href, className }: { href: Tool["href"]; className?: string }) {
  const src = objects[href] ?? `/tools/${href.split("/").at(-1)}.webp`;
  // biome-ignore lint/performance/noImgElement: small pre-sized local pictures
  return <img src={src} alt="" width={480} height={480} className={className} />;
}

function ToolList({ label, tools }: { label: string; tools: ReadonlyArray<Tool> }) {
  return (
    <ul aria-label={label} className={ui.group}>
      {tools.map((tool) => {
        return (
          <li key={tool.href}>
            <Link href={tool.href} aria-label={tool.title} className={ui.row}>
              <span className={styles.rowObject}>
                <ToolObject href={tool.href} />
              </span>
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
