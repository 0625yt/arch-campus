"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";

/** App Router와 별도로 dashboard의 스크롤 위치와 해시 링크를 관리한다. */
export function DashboardScrollReset() {
  const pathname = usePathname();

  useLayoutEffect(() => {
    void pathname;
    const container = document.querySelector<HTMLElement>("[data-dashboard-scroll]");
    if (!container) return;
    const target = document.getElementById(window.location.hash.slice(1));
    const top =
      target && container.contains(target)
        ? container.scrollTop +
          target.getBoundingClientRect().top -
          container.getBoundingClientRect().top -
          (Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0)
        : 0;
    container.scrollTo({ top, left: 0, behavior: "instant" });
  }, [pathname]);

  return null;
}
