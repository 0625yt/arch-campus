"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import {
  ARRIVE,
  PRESS,
  PUSH,
  PUSH_EASING,
  PUSH_EASING_FALLBACK,
  releaseMotion,
  routeDirection,
} from "@/lib/soft-motion";

const PRESSABLE = 'button, a[href], [role="button"], [role="tab"], summary, label:has(input)';

function prefersStill() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function pushEasing() {
  return CSS.supports("transition-timing-function", "linear(0, 1)")
    ? PUSH_EASING
    : PUSH_EASING_FALLBACK;
}

/**
 * One listener gives every control the same press: it dips and dims at once, then eases back.
 * It animates the `scale` property, so it never overwrites a `transform` used for placement.
 */
export function SoftPress() {
  useEffect(() => {
    let pressed: { element: HTMLElement; animation: Animation; at: number } | null = null;

    function onDown(event: PointerEvent) {
      if (event.button !== 0 || !event.isPrimary || prefersStill()) return;
      const element = (event.target as Element | null)?.closest<HTMLElement>(PRESSABLE);
      if (!element?.animate || element.matches(':disabled, [aria-disabled="true"], [data-still]'))
        return;
      // Full cards that happen to be links should not dim as a whole.
      if (element.getBoundingClientRect().height > 220) return;
      release();
      const animation = element.animate([{ scale: `${PRESS.scale}`, opacity: PRESS.opacity }], {
        duration: 1,
        fill: "forwards",
      });
      pressed = { element, animation, at: performance.now() };
    }

    function release() {
      if (!pressed) return;
      const { element, animation, at } = pressed;
      pressed = null;
      animation.cancel();
      if (!element.isConnected) return;
      const { frames, duration } = releaseMotion(performance.now() - at);
      element.animate(frames, { duration });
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

/** A still copy of the page on screen, so it can stay underneath while the next one arrives. */
function snapshot(main: HTMLElement): HTMLElement {
  const page = main.cloneNode(true) as HTMLElement;
  page.removeAttribute("data-dashboard-scroll");
  page.inert = true;
  page.setAttribute("aria-hidden", "true");
  // A copied canvas is blank, so a pal goes back to its still picture.
  for (const stage of page.querySelectorAll("[data-live]")) stage.removeAttribute("data-live");
  for (const media of page.querySelectorAll("video, audio, iframe")) media.remove();
  Object.assign(page.style, {
    position: "absolute",
    top: `${main.offsetTop}px`,
    left: `${main.offsetLeft}px`,
    width: `${main.offsetWidth}px`,
    height: `${main.offsetHeight}px`,
    overflow: "hidden",
    backgroundColor: "var(--color-bg)",
    pointerEvents: "none",
  });
  return page;
}

/**
 * Slides the next page over the current one, as a phone does: deeper and next menus come from
 * the right, the way back uncovers the page below. The browser's own back and forward are left
 * alone, because iPhone already slides the page for a swipe back.
 */
export function RouteMotion() {
  const pathname = usePathname();
  const previous = useRef(pathname);
  const fromHistory = useRef(false);
  const leaving = useRef<{ page: HTMLElement; scroll: number } | null>(null);

  useEffect(() => {
    const onPop = () => {
      // Query and hash changes keep the page, so they must not mute the next real move.
      fromHistory.current = window.location.pathname !== previous.current;
    };
    // The old page is gone once the route changes, so it is copied when its link is tapped.
    const onClick = (event: MouseEvent) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || prefersStill())
        return;
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>("a[href]");
      if (!link || link.origin !== location.origin || link.pathname === location.pathname) return;
      const main = document.querySelector<HTMLElement>("[data-dashboard-scroll]");
      leaving.current = main && { page: snapshot(main), scroll: main.scrollTop };
    };
    window.addEventListener("popstate", onPop);
    document.addEventListener("click", onClick, { capture: true });
    return () => {
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("click", onClick, { capture: true });
    };
  }, []);

  useLayoutEffect(() => {
    const from = previous.current;
    if (from === pathname) return;
    previous.current = pathname;
    const skip = fromHistory.current;
    fromHistory.current = false;
    const left = leaving.current;
    leaving.current = null;
    const main = document.querySelector<HTMLElement>("[data-dashboard-scroll]");
    const frame = main?.parentElement;
    if (skip || !main || !frame || prefersStill()) return;

    const direction = routeDirection(from, pathname);
    const timing = { duration: PUSH.ms, easing: pushEasing(), fill: "both" } as const;
    const running: Animation[] = [];
    const stopArrival = watchArrival(main);

    if (direction === 0 || !left) {
      running.push(...arrive(main));
    } else {
      const { page, scroll } = left;
      const forward = direction === 1;
      const [above, below] = forward ? [main, page] : [page, main];
      frame.style.position = "relative";
      main.style.position = "relative";
      // While it moves, the page holds its fixed backdrop, which is wider than the screen.
      main.style.overflowX = "clip";
      main.style.backgroundColor = "var(--color-bg)";
      above.style.zIndex = "2";
      below.style.zIndex = "1";
      frame.append(page);
      page.scrollTop = scroll;
      const cover = ["100% 0", "0 0"];
      const drift = [`${-PUSH.under * 100}% 0`, "0 0"];
      const dim = [`brightness(${1 - PUSH.dim})`, "brightness(1)"];
      running.push(
        above.animate({ translate: forward ? cover : cover.toReversed() }, timing),
        below.animate(
          {
            translate: forward ? drift.toReversed() : drift,
            filter: forward ? dim.toReversed() : dim,
          },
          timing,
        ),
      );
    }

    let done = false;
    const clear = () => {
      if (done) return;
      done = true;
      for (const animation of running) animation.cancel();
      left?.page.remove();
      frame.style.removeProperty("position");
      for (const name of ["position", "background-color", "z-index", "overflow-x"])
        main.style.removeProperty(name);
    };
    Promise.allSettled(running.map((animation) => animation.finished)).then(clear);
    return () => {
      stopArrival();
      clear();
    };
  }, [pathname]);

  return null;
}

/** Content rises a little and fades in. */
function arrive(main: HTMLElement): Animation[] {
  return Array.from(main.children).map((child) =>
    child.animate(
      [
        { opacity: 0, translate: `0 ${ARRIVE.rise}px` },
        { opacity: 1, translate: "0 0" },
      ],
      { duration: ARRIVE.ms, easing: pushEasing() },
    ),
  );
}

/** When the grey placeholder gives way to the real page, that page arrives instead of blinking in. */
function watchArrival(main: HTMLElement): () => void {
  if (!main.querySelector("[data-page-loading]")) return () => {};
  const observer = new MutationObserver(() => {
    if (main.querySelector("[data-page-loading]")) return;
    observer.disconnect();
    arrive(main);
  });
  observer.observe(main, { childList: true, subtree: true });
  return () => observer.disconnect();
}
