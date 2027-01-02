"use client";

import { useEffect } from "react";
import { guardDevice } from "@/lib/offline/device";

/** Wipes what another account left on this device, and offline copies unused for 30 days. */
export function DeviceGuard({ ownerId }: { ownerId: string }) {
  useEffect(() => {
    void guardDevice(ownerId).catch(() => {});
  }, [ownerId]);
  return null;
}
