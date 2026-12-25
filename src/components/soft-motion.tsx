"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { pressDepth, releaseKeyframes, routeDirection } from "@/lib/soft-motion";

const PRESSABLE = 'button, a[href], [role="button"], [role="tab"], summary, label:has(input)';

function prefersStill() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * One listener gives every control the same soft press. It animates the `scale` property, so
 * it neither fights Tailwind transitions nor overwrites a `transform` used for placement.
 */
export function SoftPress() {
  useEffect(() => {
    let pressed: { element: HTMLElement; animation: Animation } | null = null;

    function onDown(event: PointerEvent) {
      if (event.button !== 0 || !event.isPrimary || prefersStill()) return;
      const element = (event.target as Element | null)?.closest<HTMLElement>(PRESSABLE);
      if (!element?.animate || element.matches(':disabled, [aria-disabled="true"], [data-still]'))
        return;
      const { width, height } = element.getBoundingClientRect();
      // Full cards that happen to be links should not wobble as a whole.
      if (height > 220) return;
      release();
      const depth = pressDepth(width, height);
      const animation = element.animate([{ scale: `${depth.x} ${depth.y}` }], {
        duration: 130,
        easing: "cubic-bezier(0.2, 0, 0, 1)",
        fill: "forwards",
      });
      pressed = { element, animation };
    }

    function release() {
      if (!pressed) return;
      const { element, animation } = pressed;
      pressed = null;
      const current = getComputedStyle(element).scale;
      animation.cancel();
      if (!element.isConnected) return;
      const { width, height } = element.getBoundingClientRect();
      element.animate(releaseKeyframes(current === "none" ? "1 1" : current, width, height), {
        duration: 560,
      });
    }

    const options = { capture: true, passive: true } as const;
    document.addEventListener("pointerdown", onDown, options);
    document.addEventListener("pointerup", release, options);
    // A scroll that starts on a button cancels the pointer.
    document.addEventListener("pointercancel", release, options);
    document.addEventListener("dragend", release, options);
    window.addEventListener("blur", release);
    return () => {
      pressed?.animation.cancel();
      document.removeEventListener("pointerdown", onDown, options);
      document.removeEventListener("pointerup", release, options);
      document.removeEventListener("pointercancel", release, options);
      document.removeEventListener("dragend", release, options);
      window.removeEventListener("blur", release);
    };
  }, []);

  return null;
}

/**
 * Brings the next page in from the side it lives on. Text stays fully opaque. The browser's own
 * back and forward are left alone, because iPhone already slides the page for a swipe back.
 */
export function RouteMotion() {
  const pathname = usePathname();
  const previous = useRef(pathname);
  const fromHistory = useRef(false);

  useEffect(() => {
    const onPop = () => {
      // Query and hash changes keep the page, so they must not mute the next real move.
      fromHistory.current = window.location.pathname !== previous.current;
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useLayoutEffect(() => {
    const from = previous.current;
    if (from === pathname) return;
    previous.current = pathname;
    const skip = fromHistory.current;
    fromHistory.current = false;
    const main = document.querySelector<HTMLElement>("[data-dashboard-scroll]");
    if (skip || !main || prefersStill()) return;

    const direction = routeDirection(from, pathname);
    const distance = main.clientWidth < 768 ? 44 : 28;
    const start = direction === 0 ? "0 18px" : `${direction * distance}px 0`;
    const past = direction === 0 ? "0 -3px" : `${direction * -5}px 0`;
    main.style.overflowX = "clip";
    const running = Array.from(main.children)
      .filter((child) => !child.matches(".menu-sky, .menu-quiet"))
      .map((child) =>
        child.animate(
          [
            { translate: start, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" },
            { translate: past, offset: 0.58, easing: "ease-in-out" },
            { translate: "0 0" },
          ],
          { duration: 440 },
        ),
      );
    let replaced = false;
    const settle = () => {
      if (!replaced) main.style.removeProperty("overflow-x");
    };
    Promise.allSettled(running.map((animation) => animation.finished)).then(settle);
    return () => {
      replaced = true;
      main.style.removeProperty("overflow-x");
      for (const animation of running) animation.cancel();
    };
  }, [pathname]);

  return null;
}
