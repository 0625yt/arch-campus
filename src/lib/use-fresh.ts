"use client";

import { useEffect } from "react";

const EVERY_MS = 5 * 60 * 1000;

/**
 * Runs `refresh` every five minutes while the page is looked at, and on coming back to it after
 * longer than that. A hidden tab asks for nothing.
 */
export function useFresh(refresh: () => void) {
  useEffect(() => {
    let last = Date.now();
    const check = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < EVERY_MS) return;
      last = Date.now();
      refresh();
    };
    const timer = setInterval(check, 60 * 1000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [refresh]);
}
