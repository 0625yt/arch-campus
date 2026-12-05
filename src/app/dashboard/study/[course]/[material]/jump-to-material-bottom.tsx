"use client";

import { ArrowDownToLine } from "lucide-react";
import { useEffect, useState } from "react";

export function JumpToMaterialBottom({ targetId }: { targetId: string }) {
  const [canJump, setCanJump] = useState(false);

  useEffect(() => {
    const target = document.getElementById(targetId);
    if (!target) return;

    const root = target.closest("[data-dashboard-scroll]");
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) {
          setCanJump(!entry.isIntersecting && entry.boundingClientRect.top > 0);
        }
      },
      { root },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [targetId]);

  if (!canJump) return null;

  return (
    <button
      type="button"
      aria-controls={targetId}
      onClick={() => {
        const target = document.getElementById(targetId);
        if (!target) return;
        const scroller = target.closest("[data-dashboard-scroll]") ?? document.scrollingElement;
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        target.focus({ preventScroll: true });
        scroller?.scrollTo({
          top: scroller.scrollHeight,
          behavior: reducedMotion ? "instant" : "smooth",
        });
      }}
      className="fixed bottom-[calc(76px+env(safe-area-inset-bottom,0px))] left-5 z-30 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--color-apple-hairline)] bg-white px-3.5 text-[13px] wght-560 text-[var(--color-apple-ink)] shadow-md hover:border-[var(--color-apple-action)] hover:text-[var(--color-apple-action)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-apple-action)] md:bottom-6 md:left-6 print:hidden"
    >
      <ArrowDownToLine size={16} aria-hidden />
      <span>맨 아래로</span>
    </button>
  );
}
