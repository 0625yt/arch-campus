"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

// Show a button only once the reader is this far from the edge it jumps to.
const EDGE_GAP = 480;

/**
 * Floating "top / bottom" jump buttons for long summaries.
 *
 * - Filled cobalt so they stand out from the white summary cards.
 * - Mobile: stacked right above the "같이 보기" button (which sits above the tab bar).
 * - iPad/desktop: bottom-right corner of the viewport, next to the summary column.
 * - Each button hides itself when it would do nothing (already at top / bottom).
 */
export function SummaryScrollButtons({
  bottomTargetId,
  phoneBar = false,
}: {
  bottomTargetId: string;
  /** The phone action bar already jumps to the bottom target, so the arrow stays off the text. */
  phoneBar?: boolean;
}) {
  const [showTop, setShowTop] = useState(false);
  const [showBottom, setShowBottom] = useState(false);

  useEffect(() => {
    const scroller = getScroller();
    if (!scroller) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const { scrollTop, scrollHeight, clientHeight } = scroller;
      setShowTop(scrollTop > EDGE_GAP);
      setShowBottom(scrollHeight - clientHeight - scrollTop > EDGE_GAP);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    // The document scroller fires scroll events on window, not on <html>.
    const source: HTMLElement | Window = scroller === document.scrollingElement ? window : scroller;
    source.addEventListener("scroll", onScroll, { passive: true });
    // Summaries render progressively, so re-check when the content height changes.
    const resize = new ResizeObserver(onScroll);
    if (scroller.firstElementChild) resize.observe(scroller.firstElementChild);
    return () => {
      source.removeEventListener("scroll", onScroll);
      resize.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  if (!showTop && !showBottom) return null;

  function jump(to: "top" | "bottom") {
    const scroller = getScroller();
    if (!scroller) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (to === "bottom") {
      document.getElementById(bottomTargetId)?.focus({ preventScroll: true });
    }
    scroller.scrollTo({
      top: to === "top" ? 0 : scroller.scrollHeight,
      behavior: reducedMotion ? "instant" : "smooth",
    });
  }

  // On body: a moving page wrapper would otherwise become the frame for `fixed`.
  return createPortal(
    <nav
      aria-label="요약 빠른 이동"
      className="fixed right-3 bottom-[calc(88px+env(safe-area-inset-bottom,0px)+var(--jobs-dock-h,0px)+var(--material-bar-h,0px))] z-30 flex flex-col gap-1.5 md:right-6 md:bottom-6 lg:right-8 lg:bottom-8 print:hidden"
    >
      {showTop && (
        <JumpButton label="맨 위로" onClick={() => jump("top")}>
          <ArrowUp size={20} strokeWidth={2.4} aria-hidden />
        </JumpButton>
      )}
      {showBottom && (
        <JumpButton
          label="맨 아래로"
          onClick={() => jump("bottom")}
          controls={bottomTargetId}
          className={phoneBar ? "max-md:hidden" : undefined}
        >
          <ArrowDown size={20} strokeWidth={2.4} aria-hidden />
        </JumpButton>
      )}
    </nav>,
    document.body,
  );
}

function JumpButton({
  label,
  onClick,
  controls,
  className,
  children,
}: {
  label: string;
  onClick: () => void;
  controls?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-controls={controls}
      title={label}
      className={cn(
        "group inline-flex h-11 w-11 items-center justify-center gap-1.5 rounded-full glass-lens text-fg transition-[transform,opacity] hover:bg-surface-strong active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-apple-action)] lg:w-auto lg:px-4",
        className,
      )}
    >
      {children}
      <span className="hidden text-[16px] wght-620 lg:inline">{label}</span>
    </button>
  );
}

function getScroller(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>("[data-dashboard-scroll]") ??
    (document.scrollingElement as HTMLElement | null)
  );
}
