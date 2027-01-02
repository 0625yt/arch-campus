"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { clearNativeWidget, getArchWidget } from "@/lib/native-shell";

const MIN_INTERVAL_MS = 5 * 60 * 1000;
const REVIEW_PATH = "/dashboard/review";

/** Pushes the home-screen widget snapshot to the native shell. Renders nothing outside the app. */
export function NativeWidgetSync() {
  const pathname = usePathname();
  const syncRef = useRef<((force?: boolean) => Promise<void>) | null>(null);
  const lastPath = useRef(pathname);

  useEffect(() => {
    const widget = getArchWidget();
    if (!widget) return;
    let last = 0;
    let running = false;
    let cancelled = false;

    async function sync(force = false) {
      if (running || (!force && Date.now() - last < MIN_INTERVAL_MS)) return;
      running = true;
      last = Date.now();
      try {
        const res = await fetch("/api/widget/snapshot", { cache: "no-store" });
        if (cancelled) return;
        if (res.status === 401) {
          await clearNativeWidget();
        } else if (res.ok) {
          const body = JSON.stringify(await res.json());
          // A sign-out may have cleared the widget while this request was in flight.
          if (!cancelled) await widget?.save({ snapshot: body });
        } else {
          // Allow a retry on the next trigger instead of waiting five minutes.
          last = 0;
        }
      } catch {
        last = 0;
      } finally {
        running = false;
      }
    }

    syncRef.current = sync;
    const onVisible = () => {
      if (document.visibilityState === "visible") void sync();
    };
    void sync();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      syncRef.current = null;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  // Leaving the review screens means questions were likely answered: refresh the count and
  // the question on the widget now instead of after the five-minute wait.
  useEffect(() => {
    const previous = lastPath.current;
    lastPath.current = pathname;
    if (previous !== pathname && previous?.startsWith(REVIEW_PATH)) void syncRef.current?.(true);
  }, [pathname]);

  return null;
}
