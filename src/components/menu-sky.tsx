"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

export type MenuScene = "calendar" | "study" | "review" | "tools";

/** Which menu's light a dashboard path sits under; the home draws its own sky. */
export function menuSceneFor(pathname: string): MenuScene | null {
  if (pathname === "/dashboard") return null;
  if (pathname.startsWith("/dashboard/study") || pathname.startsWith("/dashboard/history"))
    return "study";
  if (pathname.startsWith("/dashboard/review") || pathname.startsWith("/dashboard/quiz"))
    return "review";
  if (pathname.startsWith("/dashboard/tools") || pathname.startsWith("/dashboard/chat"))
    return "tools";
  return "calendar";
}

/** Moves the soft highlight of a `.home-glass` card to the pointer. */
function trackPointer(event: PointerEvent) {
  const card = (event.target as HTMLElement | null)?.closest?.<HTMLElement>(".home-glass");
  if (!card) return;
  const rect = card.getBoundingClientRect();
  card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
  card.style.setProperty("--my", `${event.clientY - rect.top}px`);
}

/**
 * The home's four drifting lights behind every other menu, tinted per menu.
 * Sits under the content (z -1) so page sheets and dialogs stack as before.
 */
export function MenuSky({ scene: forced }: { scene?: MenuScene } = {}) {
  const pathname = usePathname();
  const scene = forced ?? menuSceneFor(pathname);

  useEffect(() => {
    if (!scene) return;
    document.addEventListener("pointermove", trackPointer, { passive: true });
    return () => document.removeEventListener("pointermove", trackPointer);
  }, [scene]);

  if (!scene) return null;
  return (
    <>
      <div className="home-sky menu-sky" data-scene={scene} aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="home-grain menu-sky" aria-hidden="true" />
    </>
  );
}
