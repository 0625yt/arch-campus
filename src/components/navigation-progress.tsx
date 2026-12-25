"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 라우팅 progress bar — App Router 전용.
 *
 * App Router는 nProgress류 라이브러리가 쓰는 router 이벤트를 노출하지 않으므로
 * 클릭 시점에서 직접 시작 신호를 받는다:
 *   1) document에 캡처 단계로 클릭 리스너 — <a href> 또는 <button data-href>를 누르면 start
 *   2) pathname/searchParams가 바뀌면 complete (전환 끝)
 *   3) 같은 URL이거나 modifier+click이면 무시
 *
 * 디자인 — 도톰한 알약 막대가 스프링으로 차오른다. 120ms 안에 끝나는 이동에는 보이지 않는다.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const tickerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (tickerRef.current) {
      clearInterval(tickerRef.current);
      tickerRef.current = null;
    }
    if (fadeTimerRef.current) {
      clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
  }, []);

  const start = useCallback(() => {
    clearTimers();
    setVisible(true);
    setProgress(8);
    // 점진 증가 — 90%까지만 자체 진행, 진짜 도착하면 100% 채움
    tickerRef.current = setInterval(() => {
      setProgress((p) => {
        if (p >= 90) return p;
        // 시작은 빠르게, 후반은 느리게 (Apple Mail 톤)
        const step = p < 30 ? 8 : p < 60 ? 4 : 1.5;
        return Math.min(90, p + step);
      });
    }, 180);
  }, [clearTimers]);

  const complete = useCallback(() => {
    clearTimers();
    setProgress(100);
    fadeTimerRef.current = setTimeout(() => {
      setVisible(false);
      setProgress(0);
    }, 420);
  }, [clearTimers]);

  // 1) 클릭 캡처 — 같은 origin, 새 URL이면 start
  useEffect(() => {
    function onClick(e: MouseEvent) {
      // 보조 키 — 새 탭/창은 우리 라우팅 아님
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const anchor = target.closest("a") as HTMLAnchorElement | null;
      if (!anchor) return;
      // download/외부 새 탭/javascript: 등은 무시
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:"))
        return;
      try {
        const url = new URL(anchor.href, window.location.origin);
        if (url.origin !== window.location.origin) return;
        // 같은 URL — 라우팅 안 일어남
        const sameUrl =
          url.pathname === window.location.pathname && url.search === window.location.search;
        if (sameUrl) return;
      } catch {
        return;
      }
      start();
    }
    document.addEventListener("click", onClick, { capture: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, [start]);

  const routeKey = `${pathname}?${searchParams.toString()}`;
  const previousRoute = useRef(routeKey);
  useEffect(() => {
    if (previousRoute.current === routeKey) return;
    previousRoute.current = routeKey;
    if (visible) complete();
  }, [routeKey, visible, complete]);

  // 안전망 — 6초 넘게 안 끝나면 강제 완료
  useEffect(() => {
    if (!visible) return;
    const safety = setTimeout(() => complete(), 6000);
    return () => clearTimeout(safety);
  }, [visible, complete]);

  // unmount cleanup
  useEffect(() => clearTimers, [clearTimers]);

  if (!visible && progress === 0) return null;

  return (
    <div aria-hidden className="route-progress" data-visible={visible || undefined}>
      <span style={{ translate: `${progress - 100}% 0` }} />
    </div>
  );
}
