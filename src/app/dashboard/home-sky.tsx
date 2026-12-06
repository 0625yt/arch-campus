"use client";

import type { SkyScene } from "./home-model";

/**
 * Four pastel lights (sky, lavender, peach, mint) drifting behind the home.
 * Fixed, non-interactive and below the content; the palette follows the scene.
 */
export function HomeSky({ scene }: { scene: SkyScene }) {
  return (
    <>
      <div className="home-sky" data-scene={scene} aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="home-grain" aria-hidden="true" />
    </>
  );
}
