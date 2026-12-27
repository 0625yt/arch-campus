/** Pure rules behind the soft press and page motion, kept apart from the DOM for tests. */

const MENU_ORDER = [
  "/dashboard",
  "/dashboard/study",
  "/dashboard/review",
  "/dashboard/calendar",
  "/dashboard/tools",
] as const;

/**
 * Timings read frame by frame (60fps) from a recording of the app this feel is modelled on.
 * A press lands at once, holds for a tap's length and lets go without a wobble; a page slides
 * in on a critically damped spring while the one below drifts back and dims.
 */
export const PRESS = { scale: 0.97, opacity: 0.65, holdMs: 100, releaseMs: 200 } as const;
export const PUSH = { ms: 420, under: 0.3, dim: 0.12 } as const;
export const ARRIVE = { ms: 400, rise: 16 } as const;

/** Share of the way travelled at each sixtieth of a second. */
const PUSH_FRAMES = [
  0, 0.2, 0.41, 0.53, 0.63, 0.72, 0.78, 0.83, 0.87, 0.9, 0.93, 0.945, 0.958, 0.969, 0.976, 0.982,
  0.987, 0.991, 0.993, 0.995, 0.996, 0.997, 0.998, 0.999, 1,
];
export const PUSH_EASING = `linear(${PUSH_FRAMES.join(", ")})`;
/** For browsers without linear(): the closest single curve. */
export const PUSH_EASING_FALLBACK = "cubic-bezier(0.32, 0.72, 0, 1)";

/** Let-go keyframes and length. A quick tap still shows its press for `holdMs`. */
export function releaseMotion(heldMs: number): { frames: Keyframe[]; duration: number } {
  const hold = Math.max(0, PRESS.holdMs - heldMs);
  const duration = hold + PRESS.releaseMs;
  const pressed = { scale: `${PRESS.scale}`, opacity: PRESS.opacity };
  return {
    duration,
    frames: [
      { ...pressed, offset: 0 },
      { ...pressed, offset: hold / duration, easing: "ease-in-out" },
      { scale: "1", opacity: 1, offset: 1 },
    ],
  };
}

function depthOf(pathname: string) {
  return pathname.split("/").filter(Boolean).length;
}

function menuIndex(pathname: string) {
  return (MENU_ORDER as readonly string[]).indexOf(pathname);
}

/**
 * Which way the next page comes from: 1 = right (next menu, one level deeper),
 * -1 = left (previous menu, back up), 0 = no clear order, so it only fades up.
 */
export function routeDirection(from: string, to: string): -1 | 0 | 1 {
  const fromMenu = menuIndex(from);
  const toMenu = menuIndex(to);
  if (fromMenu >= 0 && toMenu >= 0) return Math.sign(toMenu - fromMenu) as -1 | 0 | 1;
  if (to.startsWith(`${from}/`)) return 1;
  if (from.startsWith(`${to}/`)) return -1;
  const depth = Math.sign(depthOf(to) - depthOf(from));
  return depth as -1 | 0 | 1;
}
