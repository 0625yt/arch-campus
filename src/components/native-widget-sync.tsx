"use client";

import { useEffect } from "react";
import { clearNativeWidget, getArchWidget } from "@/lib/native-shell";

const MIN_INTERVAL_MS = 5 * 60 * 1000;

/** Pushes the home-screen widget snapshot to the native shell. Renders nothing outside the app. */
export function NativeWidgetSync() {
  useEffect(() => {
    const widget = getArchWidget();
    if (!widget) return;
    let last = 0;
    let running = false;
    let cancelled = false;

    async function sync() {
      if (running || Date.now() - last < MIN_INTERVAL_MS) return;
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

    const onVisible = () => {
      if (document.visibilityState === "visible") void sync();
    };
    void sync();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return null;
}
