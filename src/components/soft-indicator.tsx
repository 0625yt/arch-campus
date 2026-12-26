"use client";

import { usePathname } from "next/navigation";
import { type MouseEvent, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * The selected pill of a menu bar. Its leading edge arrives first and the trailing edge catches
 * up, so the pill stretches toward the tab that was tapped. Tabs opt in with `data-soft-tab`.
 */
export function SoftIndicator({ index, className }: { index: number; className: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const previous = useRef(index);

  useLayoutEffect(() => {
    const pill = ref.current;
    const bar = pill?.parentElement;
    if (!pill || !bar) return;
    const place = () => {
      const tab = bar.querySelectorAll<HTMLElement>("[data-soft-tab]")[index];
      if (!tab?.offsetWidth) {
        delete pill.dataset.ready;
        return;
      }
      pill.style.left = `${tab.offsetLeft}px`;
      pill.style.right = `${bar.clientWidth - tab.offsetLeft - tab.offsetWidth}px`;
      // The first placement must not fly in from the edge.
      if (!pill.dataset.ready) requestAnimationFrame(() => pill.setAttribute("data-ready", ""));
    };
    pill.dataset.toward = index >= previous.current ? "right" : "left";
    previous.current = index;
    place();
    const observer = new ResizeObserver(place);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [index]);

  return <span ref={ref} aria-hidden className={className} data-hidden={index < 0 || undefined} />;
}

/** The tab to highlight: the tapped one right away, then whatever the route says. */
export function useTappedPath(routePath: string) {
  const livePath = usePathname();
  const [tapped, setTapped] = useState<{ href: string; from: string } | null>(null);
  const waiting = tapped !== null && tapped.from === livePath;

  // Arriving anywhere ends the wait, so coming back here later does not light the old tap.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the route changes.
  useEffect(() => setTapped(null), [livePath]);

  useEffect(() => {
    if (!waiting) return;
    // A navigation that never lands must not leave the wrong tab lit.
    const timer = setTimeout(() => setTapped(null), 6000);
    return () => clearTimeout(timer);
  }, [waiting]);

  return {
    path: waiting ? tapped.href : routePath,
    onTap: (href: string) => (event: MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
        return;
      setTapped({ href, from: livePath });
    },
  };
}
