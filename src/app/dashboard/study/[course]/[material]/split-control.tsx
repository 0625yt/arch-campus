"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

/**
 * 자료 상세 페이지의 좌 PDF / 우 요약 분할 컨트롤.
 *
 * 3단 segmented:
 *  - pdf-only     : PDF만 (요약 숨김)
 *  - split        : 5:5 분할 (기본)
 *  - summary-only : 요약만 (PDF 숨김, 아이패드 세로의 기본)
 *
 * 상태 localStorage 영속 — 같은 사용자가 자료 사이를 오가도 마지막 선택 유지.
 *
 * 데스크톱(md+)만 노출. 모바일은 단일 컬럼 요약 + PDF 별도 탭이 더 자연스러워 컨트롤 자체 숨김.
 *
 * DESIGN.md §10 가드:
 *   - "풀 라운드 pill segmented control 무분별 X" — 액센트 위치 1곳(자료 상세)이라 OK
 *   - rounded-[8px] + 활성만 흰 배경 + 작은 그림자 (캘린더 ScaleToggle과 같은 톤)
 */

export type SplitView = "pdf-only" | "split" | "summary-only";

const STORAGE_KEY = "arch.material.splitView";
/** iPad portrait keeps its own choice: half of ~800px is too narrow to read a PDF page. */
const PORTRAIT_STORAGE_KEY = "arch.material.splitView.portrait";
const PORTRAIT_QUERY = "(min-width: 768px) and (max-width: 1023.98px) and (orientation: portrait)";

function readView(key: string): SplitView | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === "pdf-only" || raw === "split" || raw === "summary-only" ? raw : null;
  } catch {
    return null; // storage blocked: use the default
  }
}

function subscribePortrait(onChange: () => void) {
  const media = window.matchMedia(PORTRAIT_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/**
 * `ready` is false for the server render and hydration, where the screen and the saved choice
 * are unknown; the caller hides the PDF pane with CSS on iPad portrait until then.
 */
export function useSplitView() {
  const portrait = useSyncExternalStore(
    subscribePortrait,
    () => window.matchMedia(PORTRAIT_QUERY).matches,
    () => false,
  );
  const [views, setViews] = useState<{ wide: SplitView; portrait: SplitView } | null>(null);

  useEffect(() => {
    setViews({
      wide: readView(STORAGE_KEY) ?? "split",
      portrait: readView(PORTRAIT_STORAGE_KEY) ?? "summary-only",
    });
  }, []);

  const setView = useCallback(
    (next: SplitView, { remember = true }: { remember?: boolean } = {}) => {
      setViews((current) => ({
        wide: "split",
        portrait: "summary-only",
        ...current,
        [portrait ? "portrait" : "wide"]: next,
      }));
      if (!remember) return;
      try {
        window.localStorage.setItem(portrait ? PORTRAIT_STORAGE_KEY : STORAGE_KEY, next);
      } catch {
        /* noop */
      }
    },
    [portrait],
  );

  const view: SplitView = views ? (portrait ? views.portrait : views.wide) : "split";
  return { view, setView, portrait, ready: views !== null };
}

interface Option {
  value: SplitView;
  label: string;
  ariaLabel: string;
}

const OPTIONS: Option[] = [
  { value: "pdf-only", label: "PDF만", ariaLabel: "PDF만 보기" },
  { value: "split", label: "5:5", ariaLabel: "절반씩 보기" },
  { value: "summary-only", label: "요약만", ariaLabel: "요약만 보기" },
];

export function SplitControl({
  view,
  onChange,
  className,
}: {
  view: SplitView;
  onChange: (v: SplitView) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label="분할 보기"
      className={`inline-flex items-center gap-0.5 rounded-[8px] bg-[var(--color-apple-pearl)] p-0.5 ${className ?? ""}`}
    >
      {OPTIONS.map((o) => {
        const active = view === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={o.ariaLabel}
            onClick={() => onChange(o.value)}
            className={`inline-flex h-6 items-center justify-center rounded-[6px] px-2.5 text-[12px] transition-all pointer-coarse:h-10 pointer-coarse:px-3.5 pointer-coarse:text-[14px] ${
              active
                ? "wght-620 bg-white text-[var(--color-apple-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                : "wght-450 text-[var(--color-apple-muted)] hover:text-[var(--color-apple-ink)]"
            }`}
            style={{ letterSpacing: "-0.012em" }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
