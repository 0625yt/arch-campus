"use client";

import {
  BookOpen,
  ChevronRight,
  FileText,
  History,
  LayoutGrid,
  Search,
  Wrench,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { TOOL_CATALOG } from "@/app/dashboard/tools/tool-catalog";
import { Modal } from "@/components/modal";
import { Kbd } from "@/components/primitives";
import { cn } from "@/lib/utils";

type Course = { id: string; name: string; professor: string | null; location: string | null };
type Activity = { id: string; title: string; kindLabel: string; href: string };
type Material = { id: string; title: string; course_id: string | null };
type MaterialLookup = { query: string; items: Material[]; more: boolean; failed?: boolean };
type SearchItem = {
  id: string;
  title: string;
  href: string;
  detail: string;
  keywords?: string;
};
type ResultGroup = { label: string; icon: typeof Search; items: SearchItem[] };

const PAGES: SearchItem[] = [
  { id: "today", href: "/dashboard/today", title: "오늘 할 일", detail: "다가오는 수업과 마감" },
  { id: "study", href: "/dashboard/study", title: "공부", detail: "학기별 과목과 강의 자료" },
  {
    id: "calendar",
    href: "/dashboard/calendar",
    title: "일정",
    detail: "시간표, 개인 일정, 학사 일정",
    keywords: "캘린더",
  },
  { id: "review", href: "/dashboard/review", title: "복습", detail: "틀린 문제와 다음 복습일" },
  { id: "tools", href: "/dashboard/tools", title: "도구", detail: "과제, 발표, 시험 준비" },
  {
    id: "quiz",
    href: "/dashboard/quiz",
    title: "내 문제",
    detail: "만들어 둔 문제 세트",
    keywords: "퀴즈",
  },
  { id: "grades", href: "/dashboard/grades", title: "성적", detail: "학기별 학점과 평점" },
  {
    id: "history",
    href: "/dashboard/history",
    title: "활동 기록",
    detail: "학습과 도구 사용 기록",
  },
  { id: "settings", href: "/dashboard/settings", title: "설정", detail: "계정, 보안, 화면, 알림" },
  { id: "plans", href: "/plans", title: "구독 및 설치", detail: "요금제, 설치형 앱 받기" },
  { id: "home", href: "/dashboard", title: "내 캠퍼스", detail: "학기와 시간표", keywords: "홈" },
];

function matches(item: SearchItem, words: string[]) {
  const text = [item.title, item.detail, item.keywords].join(" ").normalize("NFC").toLowerCase();
  return words.every((word) => text.includes(word));
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.isComposing || event.defaultPrevented) return;
      const anotherDialog = document.querySelector('[role="dialog"][aria-modal="true"]');
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value && !anotherDialog);
      } else if (
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !(
          event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest("input,textarea,select"))
        ) &&
        !anotherDialog
      ) {
        event.preventDefault();
        setOpen(true);
      }
    }
    const show = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("campus:open-search", show);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("campus:open-search", show);
    };
  }, []);

  if (!open) return null;
  return <SearchDialog onClose={() => setOpen(false)} />;
}

function SearchDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState("");
  const [activeItem, setActiveItem] = useState<string | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [recent, setRecent] = useState<Activity[]>([]);
  const [coursesFailed, setCoursesFailed] = useState(false);
  const [materialLookup, setMaterialLookup] = useState<MaterialLookup | null>(null);
  const [retry, setRetry] = useState(0);
  const query = input.trim().normalize("NFC");

  // biome-ignore lint/correctness/useExhaustiveDependencies: The same lists can be retried.
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, cache: "no-store" as const };
    void fetch("/api/courses", options)
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        if (controller.signal.aborted) return;
        setCoursesFailed(!result?.ok);
        if (result?.ok) setCourses(result.courses);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCoursesFailed(true);
      });
    void fetch("/api/activity?limit=4", options)
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        if (!controller.signal.aborted && result?.ok) setRecent(result.activities);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [retry]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: The same query can be retried.
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/materials/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Material search failed");
        const result: { items: Material[]; more: boolean } = await response.json();
        if (!controller.signal.aborted) setMaterialLookup({ query, ...result });
      } catch {
        if (!controller.signal.aborted)
          setMaterialLookup({ query, items: [], more: false, failed: true });
      }
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, retry]);

  const words = query.toLowerCase().split(/\s+/u);
  const materialResult = materialLookup?.query === query ? materialLookup : null;
  const groups: ResultGroup[] = query
    ? [
        {
          label: "페이지",
          icon: LayoutGrid,
          items: PAGES.filter((item) => matches(item, words)),
        },
        {
          label: "도구",
          icon: Wrench,
          items: TOOL_CATALOG.map((tool) => ({
            id: tool.href,
            title: tool.title,
            detail: tool.output,
            keywords: tool.keywords,
            href: tool.href,
          })).filter((item) => matches(item, words)),
        },
        {
          label: "과목",
          icon: BookOpen,
          items: courses
            .map((course) => ({
              id: course.id,
              title: course.name,
              detail: [course.professor, course.location].filter(Boolean).join(", ") || "과목 자료",
              href: `/dashboard/study/${course.id}`,
            }))
            .filter((item) => matches(item, words))
            .slice(0, 8),
        },
        {
          label: "자료",
          icon: FileText,
          items: (materialResult?.items ?? []).map((item) => ({
            id: item.id,
            title: item.title,
            detail: item.course_id
              ? (courses.find((course) => course.id === item.course_id)?.name ?? "과목 자료")
              : "과목 미분류",
            href: `/dashboard/study/${item.course_id ?? "unassigned"}/${item.id}`,
          })),
        },
      ]
    : [
        {
          label: "최근 작업",
          icon: History,
          items: recent.map((item) => ({ ...item, detail: item.kindLabel })),
        },
        { label: "바로 가기", icon: LayoutGrid, items: PAGES.slice(0, 5) },
      ];
  const items = groups.flatMap((group) => group.items);
  const selectedIndex = items.length
    ? Math.max(
        items.findIndex((item) => item.id === activeItem),
        0,
      )
    : -1;
  const optionId = (index: number) => `${listId}-option-${index}`;

  function onInputKey(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) {
      event.stopPropagation();
      return;
    }
    if (!items.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const offset = event.key === "ArrowDown" ? 1 : -1;
      const next = (selectedIndex + offset + items.length) % items.length;
      setActiveItem(items[next].id);
      document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      onClose();
      router.push(items[selectedIndex].href);
    }
  }

  let index = 0;
  return (
    <Modal open title="명령 팔레트" chromeless size="lg" onClose={onClose}>
      <div className="flex max-h-[min(70dvh,580px)] min-h-0 flex-col bg-bg sm:max-h-[min(74dvh,640px)]">
        <div className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-2.5 sm:px-5">
          <Search size={20} aria-hidden className="shrink-0 text-accent" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label="전체 검색"
            aria-expanded={items.length > 0}
            aria-controls={listId}
            aria-activedescendant={selectedIndex >= 0 ? optionId(selectedIndex) : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            enterKeyHint="go"
            spellCheck={false}
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              setActiveItem(null);
            }}
            onKeyDown={onInputKey}
            maxLength={100}
            placeholder="과목, 자료 제목, 도구 검색"
            className="min-h-11 min-w-0 flex-1 bg-transparent text-base wght-560 text-fg outline-none placeholder:wght-450 placeholder:text-fg-muted"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="검색 닫기"
            className="inline-grid size-11 shrink-0 place-items-center rounded-lg text-fg-muted hover:bg-surface-strong hover:text-fg"
          >
            <X size={19} aria-hidden />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-2 py-2 sm:px-3">
          <div id={listId} role="listbox" aria-label="검색 결과" hidden={!items.length}>
            {groups
              .filter((group) => group.items.length)
              .map(({ label, icon: Icon, items: rows }) => (
                // biome-ignore lint/a11y/useSemanticElements: A listbox option group is not a fieldset.
                <div key={label} role="group" aria-label={label} className="pb-2 last:pb-0">
                  <p aria-hidden className="px-3 pb-1.5 pt-2 text-xs wght-700 text-fg-muted">
                    {label}
                  </p>
                  {rows.map((item) => {
                    const position = index++;
                    return (
                      <Link
                        key={item.id}
                        id={optionId(position)}
                        role="option"
                        aria-selected={position === selectedIndex}
                        tabIndex={-1}
                        href={item.href}
                        prefetch={false}
                        onClick={onClose}
                        onMouseEnter={() => setActiveItem(item.id)}
                        className={cn(
                          "flex min-h-12 items-center gap-3 rounded-lg px-3 py-2 text-fg",
                          position === selectedIndex
                            ? "bg-[var(--color-apple-action-soft)]"
                            : "hover:bg-surface",
                        )}
                      >
                        <Icon
                          size={17}
                          aria-hidden
                          strokeWidth={1.65}
                          className="shrink-0 text-fg-muted"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-sm wght-620">
                            {item.title.normalize("NFC")}
                          </span>
                          <span className="block break-words text-xs leading-relaxed text-fg-muted">
                            {item.detail}
                          </span>
                        </span>
                        <ChevronRight size={15} aria-hidden className="shrink-0 text-fg-muted" />
                      </Link>
                    );
                  })}
                </div>
              ))}
          </div>
          {query &&
            (!materialResult || (!items.length && !materialResult.failed && !coursesFailed)) && (
              <p role="status" className="px-3 py-4 text-sm text-fg-muted">
                {materialResult
                  ? "검색 결과가 없어요. 과목명이나 파일 제목을 짧게 입력해 보세요."
                  : "자료를 찾는 중이에요…"}
              </p>
            )}
          {(materialResult?.failed || coursesFailed) && (
            <div className="flex flex-wrap items-center justify-between gap-1 px-3 py-2 text-sm">
              <p role="status" className="text-fg-muted">
                {materialResult?.failed
                  ? "자료 검색을 완료하지 못했어요."
                  : "과목을 불러오지 못했어요."}
              </p>
              <button
                type="button"
                onClick={() => {
                  inputRef.current?.focus();
                  setMaterialLookup(null);
                  setRetry((attempt) => attempt + 1);
                }}
                className="min-h-11 rounded-lg px-3 wght-620 text-accent hover:bg-surface-strong"
              >
                다시 검색
              </button>
            </div>
          )}
          {materialResult?.more && (
            <p className="px-3 pb-2 pt-3 text-xs text-fg-muted">
              최근 자료 15개를 표시했어요. 파일 제목을 더 입력하면 범위를 좁힐 수 있어요.
            </p>
          )}
        </div>
        <div
          aria-hidden
          className="hidden items-center gap-3 border-t border-line bg-surface px-5 py-2 text-xs text-fg-muted md:flex"
        >
          <span className="inline-flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> 이동
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd>Enter</Kbd> 열기
          </span>
          <span className="ml-auto inline-flex items-center gap-1.5">
            <Kbd>Esc</Kbd> 닫기
          </span>
        </div>
      </div>
    </Modal>
  );
}
