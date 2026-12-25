/** Pure rules behind the soft press and page motion, kept apart from the DOM for tests. */

const MENU_ORDER = [
  "/dashboard",
  "/dashboard/study",
  "/dashboard/review",
  "/dashboard/calendar",
  "/dashboard/tools",
] as const;

/**
 * How far a control sinks under a finger. The edge moves about the same number of pixels on
 * every control, so a small icon and a full-width row feel like the same material.
 */
export function pressDepth(width: number, height: number): { x: number; y: number } {
  const x = Math.min(0.08, 7 / Math.max(width, 1));
  const y = Math.min(0.1, 5 / Math.max(height, 1));
  return { x: 1 - x, y: 1 - y };
}

/** Release keyframes: width and height swing against each other, like jelly settling. */
export function releaseKeyframes(from: string, width: number, height: number): Keyframe[] {
  const depth = pressDepth(width, height);
  const x = 1 - depth.x;
  const y = 1 - depth.y;
  const at = (sx: number, sy: number) => `${(1 + sx * x).toFixed(4)} ${(1 + sy * y).toFixed(4)}`;
  return [
    { scale: from, offset: 0, easing: "ease-out" },
    // A quick tap may not have sunk yet, so it always passes through the pressed shape.
    { scale: at(-0.9, -0.9), offset: 0.14, easing: "ease-in-out" },
    { scale: at(0.55, -0.3), offset: 0.38, easing: "ease-in-out" },
    { scale: at(-0.2, 0.35), offset: 0.6, easing: "ease-in-out" },
    { scale: at(0.08, -0.12), offset: 0.8, easing: "ease-in-out" },
    { scale: "1 1", offset: 1 },
  ];
}

function depthOf(pathname: string) {
  return pathname.split("/").filter(Boolean).length;
}

function menuIndex(pathname: string) {
  return (MENU_ORDER as readonly string[]).indexOf(pathname);
}

/**
 * Which way the next page comes from: 1 = right (next menu, one level deeper),
 * -1 = left (previous menu, back up), 0 = no clear order, so it only rises.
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
