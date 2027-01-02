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

function load(force = false) {
  if (loading || (!force && meters && Date.now() - loadedAt < STALE_MS)) return;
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
  useEffect(() => load(), []);
  return useSyncExternalStore(
    subscribe,
    () => meters?.[meter] ?? null,
    () => null,
  );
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
