"use client";

import { useEffect, useSyncExternalStore } from "react";
import { type Allowance, allowanceText } from "@/lib/allowance-text";
import type { PlanMeter } from "@/lib/plans";

/*
 * One read of /api/plan-usage shared by every hint on the page. During the free beta the route
 * answers enforced: false and every hint stays empty, so nothing suggests a limit that is off.
 */
type Meters = Partial<Record<PlanMeter, Allowance>>;

const STALE_MS = 30_000;
let meters: Meters | null = null;
let loadedAt = 0;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

/** The first moment a shown count stops being true: a month or today's chat cap refills. */
function nextReset(): number {
  let soonest = Number.POSITIVE_INFINITY;
  for (const allowance of Object.values(meters ?? {})) {
    const at = Date.parse(allowance?.resetsAt ?? "");
    if (Number.isFinite(at)) soonest = Math.min(soonest, at);
  }
  return soonest;
}

function fresh(): boolean {
  const now = Date.now();
  return meters !== null && now - loadedAt < STALE_MS && now < nextReset();
}

function load(force = false) {
  if (loading || (!force && fresh())) return;
  loading = fetch("/api/plan-usage", { cache: "no-store" })
    .then(async (response) => {
      if (!response.ok) return;
      const body = (await response.json()) as { ok: boolean; enforced?: boolean; meters?: Meters };
      if (!body.ok) return;
      meters = body.enforced ? (body.meters ?? {}) : {};
      loadedAt = Date.now();
      for (const listener of listeners) listener();
    })
    // A hint that cannot load says nothing; the server still answers a refused request itself.
    .catch(() => {})
    .finally(() => {
      loading = null;
    });
}

/** Call after something that spends an allowance was accepted. */
export function refreshAllowance() {
  load(true);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAllowance(meter: PlanMeter): Allowance | null {
  useEffect(() => {
    load();
    // A page left open past midnight or the 1st, or while another tab spent some, reads again
    // when the student comes back to it.
    const onReturn = () => {
      if (document.visibilityState === "visible") load();
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, []);
  const allowance = useSyncExternalStore(
    subscribe,
    () => meters?.[meter] ?? null,
    () => null,
  );
  // On screen at the moment it refills: read again then.
  const resetsAt = allowance ? Date.parse(allowance.resetsAt) : Number.NaN;
  useEffect(() => {
    if (!Number.isFinite(resetsAt)) return;
    const wait = resetsAt - Date.now() + 1000;
    // setTimeout cannot wait past ~24.8 days; a month reset that far away is caught on return.
    if (wait > 2 ** 31 - 1) return;
    const timer = window.setTimeout(() => load(true), Math.max(5000, wait));
    return () => window.clearTimeout(timer);
  }, [resetsAt]);
  return allowance;
}

export function AllowanceNote({ meter, className }: { meter: PlanMeter; className?: string }) {
  const allowance = useAllowance(meter);
  if (!allowance) return null;
  return (
    <span
      className={className}
      data-allowance-empty={allowance.left === 0 || undefined}
      aria-live="polite"
    >
      {allowanceText(allowance)}
    </span>
  );
}
