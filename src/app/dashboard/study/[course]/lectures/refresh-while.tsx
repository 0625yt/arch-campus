"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Reloads the list's server data while a lecture is still being organized. */
export function RefreshWhile({ active }: { active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 8000);
    return () => clearInterval(timer);
  }, [active, router]);
  return null;
}
