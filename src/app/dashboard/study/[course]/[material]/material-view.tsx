"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CoreSummaryT } from "@/lib/core-summary";
import type { SummarizeOutputT } from "@/lib/schemas";
import { ChatPanel } from "./chat-panel";
import { PdfLoading } from "./pdf-loading";
import { SplitControl, useSplitView } from "./split-control";
import { SummaryPane } from "./summary-column";

// react-pdf는 클라이언트 전용 (SSR 평가 시 DOMMatrix 터짐) — ssr:false로만 로드.
const PdfCanvasViewer = dynamic(
  () => import("./pdf-canvas-viewer").then((m) => m.PdfCanvasViewer),
  { ssr: false, loading: () => <PdfLoading /> },
);

/**
 * 자료 상세의 split-view 본체.
 *
 * 데스크톱(md+):
 *  - flex row — 좌 PDF / 가운데 핸들 / 우 요약. 좌측 flex-basis %로 비율.
 *  - segmented preset: PDF만 / 5:5 / 요약만.
 *  - 핸들 드래그: setPointerCapture()로 핸들이 포인터 잡고, mousemove에서
 *    React state 거치지 않고 ref로 직접 inline style 갱신 → 60fps 부드러움.
 *    pointerup 1회만 React state + localStorage 커밋.
 *
 * 모바일(<md): 단일 컬럼 요약만. 페이지 칩은 새 탭 PDF.
 */
export function MaterialView({
  pdfUrl,
  summary,
  coreSummary,
  materialId,
  materialTitle,
  className,
}: {
  pdfUrl: string;
  summary: SummarizeOutputT;
  coreSummary?: CoreSummaryT | null;
  materialId: string;
  materialTitle: string;
  className?: string;
}) {
  const [pageRequest, setPageRequest] = useState({ page: 1, nonce: 0 });
  const { view, setView, portrait, ready } = useSplitView();
  const [ratio, commitRatio] = useSplitRatio();
  const [chatOpen, setChatOpen] = useState(false);
  // The phone action bar and the chat panel are position:fixed. The page wraps this section in
  // `fade-up`, whose finished animation leaves an identity transform behind; a transformed
  // ancestor becomes the containing block of fixed children, so they would scroll with the
  // section instead of staying on screen. Render them at <body>, as the calendar sheet does.
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setPortalTarget(document.body);
  }, []);

  // Let the jump buttons and the page's bottom padding clear the phone action bar.
  const phoneBarVisible = portalTarget !== null && !chatOpen;
  useEffect(() => {
    if (!phoneBarVisible) return;
    const root = document.documentElement;
    root.style.setProperty("--material-bar-h", `${PHONE_BAR_HEIGHT + 8}px`);
    return () => {
      root.style.removeProperty("--material-bar-h");
    };
  }, [phoneBarVisible]);

  // 드래그 중 부드러움을 위해 — DOM 직접 갱신용 refs.
  const rootRef = useRef<HTMLDivElement | null>(null);
  const leftRef = useRef<HTMLDivElement | null>(null);
  const rightRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const liveRatioRef = useRef(ratio);

  // ratio가 외부에서(localStorage 로드 등) 바뀌면 ref 동기화
  useEffect(() => {
    liveRatioRef.current = ratio;
  }, [ratio]);

  function jumpDesktop(target: number) {
    // 같은 p.N을 다시 눌러도 사용자가 PDF를 수동으로 스크롤한 뒤
    // 원문 위치로 돌아갈 수 있도록 요청 자체를 매번 새로 만든다.
    setPageRequest((current) => ({
      page: target,
      nonce: current.nonce + 1,
    }));
    if (view !== "summary-only") return;
    // On iPad portrait a page chip opens the page full width. It is a quick look, so the next
    // material still opens on the summary.
    if (portrait) setView("pdf-only", { remember: false });
    else setView("split");
  }
  function jumpMobile(target: number) {
    window.open(`${pdfUrl}#page=${target}`, "_blank", "noopener");
  }
  function jumpFromChat(target: number) {
    if (typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches) {
      jumpDesktop(target);
    } else {
      jumpMobile(target);
    }
  }

  // 드래그 시작 — setPointerCapture로 핸들이 포인터 독점.
  // 캡처되면 마우스가 어디로 가든 pointermove 이벤트는 핸들이 받음.
  const startDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const handle = handleRef.current;
      if (!handle) return;
      handle.setPointerCapture(e.pointerId);
      draggingRef.current = true;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      // 드래그 시작하면 split로 전환 — 컬럼 둘 다 보여야 함
      if (view !== "split") setView("split");
      // 드래그 중 transition off
      const left = leftRef.current;
      const right = rightRef.current;
      if (left) left.style.transition = "none";
      if (right) right.style.transition = "none";
    },
    [view, setView],
  );

  // 핸들에 바인딩된 pointermove — capture된 상태라 어디서든 호출됨.
  // requestAnimationFrame으로 throttle.
  const rafRef = useRef<number | null>(null);
  const onPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const root = rootRef.current;
    if (!root) return;
    // 매 이벤트마다 rAF — 한 프레임에 여러 번 발화해도 한 번만 페인트
    if (rafRef.current != null) return;
    const clientX = e.clientX;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const rect = root.getBoundingClientRect();
      const x = clientX - rect.left;
      const paneWidth = Math.max(1, rect.width - SPLIT_HANDLE_WIDTH);
      const next = clamp((x - SPLIT_HANDLE_WIDTH / 2) / paneWidth, MIN_RATIO, MAX_RATIO);
      liveRatioRef.current = next;
      const left = leftRef.current;
      const right = rightRef.current;
      if (left) left.style.flexBasis = splitBasis(next);
      if (right) right.style.flexBasis = splitBasis(1 - next);
    });
  }, []);

  const endDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      const handle = handleRef.current;
      if (handle?.hasPointerCapture(e.pointerId)) {
        handle.releasePointerCapture(e.pointerId);
      }
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
      const left = leftRef.current;
      const right = rightRef.current;
      if (left) left.style.removeProperty("transition");
      if (right) right.style.removeProperty("transition");
      // React state + localStorage에 한 번만 반영
      commitRatio(liveRatioRef.current);
    },
    [commitRatio],
  );

  const resizeFromKeyboard = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (view !== "split") return;

      let next: number;
      switch (event.key) {
        case "ArrowLeft":
          next = liveRatioRef.current - KEYBOARD_RATIO_STEP;
          break;
        case "ArrowRight":
          next = liveRatioRef.current + KEYBOARD_RATIO_STEP;
          break;
        case "Home":
          next = MIN_RATIO;
          break;
        case "End":
          next = MAX_RATIO;
          break;
        default:
          return;
      }

      event.preventDefault();
      const safe = clamp(next, MIN_RATIO, MAX_RATIO);
      liveRatioRef.current = safe;
      commitRatio(safe);
    },
    [commitRatio, view],
  );

  // unmount cleanup
  useEffect(() => {
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    };
  }, []);

  // preset(pdf-only / summary-only) — flex-basis로 즉시 잠금
  const leftBasis =
    view === "pdf-only" ? "100%" : view === "summary-only" ? "0%" : splitBasis(ratio);
  const rightBasis =
    view === "pdf-only" ? "0%" : view === "summary-only" ? "100%" : splitBasis(1 - ratio);

  return (
    <section className={className}>
      {/* iPad portrait shows one pane at a time, so the switch stays in reach while scrolling. */}
      <div
        className={`mb-4 hidden items-center justify-end gap-2 md:flex ${portrait ? "sticky top-2 z-30" : ""}`}
      >
        <SplitControl
          view={view}
          onChange={(next) => {
            if (next === "split") commitRatio(0.5);
            setView(next);
          }}
        />
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          className="inline-flex h-[30px] items-center rounded-full border pointer-coarse:h-11 pointer-coarse:px-4 pointer-coarse:text-[14px] border-[var(--color-apple-hairline)] bg-white px-3 text-[12px] wght-560 text-[var(--color-apple-ink)] hover:border-[var(--color-apple-action)] hover:text-[var(--color-apple-action)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          이 자료 같이 보기
        </button>
      </div>

      <a
        href={pdfUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mb-3 inline-flex min-h-10 items-center text-sm text-[var(--color-apple-action)] md:hidden"
      >
        PDF 원문 열기
      </a>
      <div ref={rootRef} className="md:flex md:flex-row md:items-stretch">
        {/* 좌: PDF — flex item. 드래그 중엔 transition off (style 직접 변경) */}
        <div
          ref={leftRef}
          className={`sticky hidden min-w-0 ${portrait ? "top-16 h-[calc(100dvh-5rem)]" : "top-4 h-[calc(100dvh-2rem)]"} ${ready ? "" : HIDE_ON_PORTRAIT} shrink-0 overflow-hidden rounded-[18px] bg-[color-mix(in_srgb,var(--color-bg)_92%,transparent)] shadow-[var(--glass-shadow)] transition-[flex-basis] duration-300 ease-out md:block ${view === "summary-only" ? "invisible" : ""}`}
          style={{ flexBasis: leftBasis }}
        >
          <div className="h-full w-full" id="arch-pdf-wrap">
            <PdfCanvasViewer
              src={pdfUrl}
              page={pageRequest.page}
              requestNonce={pageRequest.nonce}
            />
          </div>
        </div>

        {/* 가운데 핸들 — 16px 폭. ::before로 ±8px hit-area. setPointerCapture로 드래그 안정성. */}
        {/* biome-ignore lint/a11y/useSemanticElements: range-valued interactive separator는 자식 grip을 가질 수 없는 void 요소 <hr>로 표현할 수 없다. */}
        <div
          ref={handleRef}
          role="separator"
          aria-orientation="vertical"
          aria-label="PDF와 요약 너비 조절"
          aria-controls="arch-pdf-wrap arch-summary-wrap"
          aria-valuemin={MIN_RATIO * 100}
          aria-valuemax={MAX_RATIO * 100}
          aria-valuenow={Math.round(ratio * 100)}
          aria-valuetext={`PDF ${Math.round(ratio * 100)}%, 요약 ${Math.round((1 - ratio) * 100)}%`}
          tabIndex={view === "split" ? 0 : -1}
          onKeyDown={resizeFromKeyboard}
          onPointerDown={startDrag}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onDoubleClick={() => commitRatio(0.5)}
          title="드래그하거나 방향키로 너비 조절 · 더블클릭하면 5:5"
          className={`group sticky top-4 z-20 h-[calc(100dvh-2rem)] w-4 shrink-0 cursor-col-resize touch-none select-none rounded-[6px] outline-none before:absolute before:inset-y-0 before:-left-2 before:-right-2 before:content-[''] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-apple-action)] ${
            view === "split" ? "hidden md:block" : "hidden"
          } ${ready ? "" : HIDE_ON_PORTRAIT}`}
        >
          {/* 가운데 1px 라인 */}
          <span className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-px -translate-x-1/2 bg-[var(--color-apple-hairline)] transition-colors group-hover:bg-[var(--color-apple-action)] group-active:bg-[var(--color-apple-action)]" />
          {/* grip — 옅게 상시, 호버/드래그 시 강조 */}
          <span
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-[11px] wght-560 text-[var(--color-apple-muted)] opacity-40 transition-all group-hover:text-[var(--color-apple-action)] group-hover:opacity-100 group-active:text-[var(--color-apple-action)] group-active:opacity-100"
          >
            ⋮⋮
          </span>
        </div>

        {/* 우: 요약 */}
        <div
          ref={rightRef}
          id="arch-summary-wrap"
          className={`min-w-0 shrink-0 transition-[flex-basis] duration-300 ease-out ${view === "pdf-only" ? "md:invisible" : ""} ${ready ? "" : FULL_ON_PORTRAIT}`}
          style={{ flexBasis: rightBasis }}
        >
          <SummaryPane
            summary={summary}
            coreSummary={coreSummary}
            onPageClick={jumpFromChat}
            materialId={materialId}
            materialTitle={materialTitle}
          />
        </div>
      </div>

      {portalTarget &&
        createPortal(
          <>
            {phoneBarVisible && (
              // Phones: the two next moves stay in reach above the tab bar (and the jobs dock).
              // No `home-glass` here: its unlayered `position: relative` beats Tailwind's `fixed`.
              <div
                data-material-phone-bar
                className="glass-card fixed inset-x-3 z-30 flex items-center gap-2 rounded-[24px] p-1.5 md:hidden print:hidden"
                style={{
                  bottom: "calc(80px + env(safe-area-inset-bottom, 0px) + var(--jobs-dock-h, 0px))",
                  height: PHONE_BAR_HEIGHT,
                }}
              >
                <button
                  type="button"
                  onClick={() => setChatOpen(true)}
                  className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-[var(--color-accent-soft)] px-4 text-[15px] wght-600 text-accent"
                >
                  질문하기
                </button>
                <a
                  href="#generate"
                  className="inline-flex min-h-11 flex-[1.4] items-center justify-center rounded-full bg-accent px-4 text-[15px] wght-600 text-on-accent"
                >
                  이 자료로 문제 만들기
                </a>
              </div>
            )}
            <ChatPanel
              open={chatOpen}
              onClose={() => setChatOpen(false)}
              materialId={materialId}
              materialTitle={materialTitle}
              onJumpPage={jumpFromChat}
            />
          </>,
          portalTarget,
        )}
    </section>
  );
}

/** Before the saved view is known, iPad portrait must not flash the half-width PDF. */
const HIDE_ON_PORTRAIT =
  "[@media(min-width:768px)_and_(max-width:1023.98px)_and_(orientation:portrait)]:hidden!";
const FULL_ON_PORTRAIT =
  "[@media(min-width:768px)_and_(max-width:1023.98px)_and_(orientation:portrait)]:basis-full!";

/** 44px buttons plus the bar's 6px padding on each side. */
const PHONE_BAR_HEIGHT = 56;

export function PageChip({ page, onClick }: { page: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center rounded-[6px] border border-[var(--color-apple-hairline)] bg-white px-1.5 py-0.5 text-[11px] wght-560 tabular-nums text-[var(--color-apple-muted)] hover:border-[var(--color-apple-action)] hover:text-[var(--color-apple-action)]"
      style={{ letterSpacing: "-0.012em" }}
    >
      p.{page}
    </button>
  );
}

// ─────────────────────────────────────────────────────────────
// 드래그 ratio 영속 + 한계
// ─────────────────────────────────────────────────────────────
const RATIO_STORAGE_KEY = "arch.material.splitRatio";
const SPLIT_HANDLE_WIDTH = 16;

function splitBasis(ratio: number) {
  return `calc(${ratio * 100}% - ${ratio * SPLIT_HANDLE_WIDTH}px)`;
}

const MIN_RATIO = 0.2; // PDF가 20% 미만으로 줄면 의미 없음
const MAX_RATIO = 0.8; // 요약이 20% 미만이면 글자 잘림
const KEYBOARD_RATIO_STEP = 0.05; // 방향키 한 번에 5%p

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function useSplitRatio(): [number, (v: number) => void] {
  // SSR-safe: 첫 렌더 기본 0.5. 마운트 후 localStorage 반영.
  const [ratio, setRatioState] = useState<number>(0.5);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(RATIO_STORAGE_KEY);
      if (raw) {
        const n = parseFloat(raw);
        if (Number.isFinite(n)) setRatioState(clamp(n, MIN_RATIO, MAX_RATIO));
      }
    } catch {
      /* noop */
    }
  }, []);

  const commit = useCallback((next: number) => {
    const safe = clamp(next, MIN_RATIO, MAX_RATIO);
    setRatioState(safe);
    try {
      window.localStorage.setItem(RATIO_STORAGE_KEY, String(safe));
    } catch {
      /* noop */
    }
  }, []);

  return [ratio, commit];
}
