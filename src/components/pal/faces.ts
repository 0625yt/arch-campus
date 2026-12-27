import type { PalFace } from "@/lib/pal";

/**
 * The eyes, printed on the skin. Each is drawn in a box from -1.6 to 1.6, y down. Corners and
 * line ends are always round: anything sharp looks stuck on.
 */
export interface Eye {
  /** Filled in glossy ink. */
  ink?: string;
  /** Filled over the ink, each in its own colour. */
  paint?: readonly (readonly [path: string, color: string])[];
  /** Drawn as a round-ended ink line. */
  line?: string;
  /** Filled in white. */
  light?: string;
}
/** Where the lamp catches the ink, and the ink itself. */
export const INK = ["#6A6478", "#15111C"] as const;
export const EYE_LINE = 0.56;

const oval = (x: number, y: number, a: number, b: number) =>
  `M${x - a} ${y}a${a} ${b} 0 1 0 ${2 * a} 0a${a} ${b} 0 1 0 ${-2 * a} 0Z`;
const round: Eye = {
  ink: oval(0, 0, 0.92, 1.36),
  light: `${oval(-0.3, -0.64, 0.25, 0.3)}${oval(0.32, 0.62, 0.12, 0.14)}`,
};
/** A heavy lid: it sags in the middle and rolls over the corners. */
const flat: Eye = {
  ink: "M-0.72 -0.72Q0 -0.6 0.72 -0.72C0.96 -0.76 1.06 -0.6 1.04 -0.3C0.99 0.58 0.6 1.08 0 1.08S-0.99 0.58 -1.04 -0.3C-1.06 -0.6 -0.96 -0.76 -0.72 -0.72Z",
  light: oval(-0.42, -0.22, 0.2, 0.22),
};
const arc = "M-0.86 0.42C-0.62 -0.56 0.62 -0.56 0.86 0.42";
const lid = "M-0.84 -0.14C-0.5 0.36 0.5 0.36 0.84 -0.14";
const dot: Eye = { ink: oval(0, 0, 0.74, 0.86), light: oval(-0.22, -0.32, 0.22, 0.24) };
/** Tears well up along the lower half. */
const wet: Eye = {
  ink: oval(0, 0, 1.06, 1.36),
  paint: [
    ["M-1.02 0.36Q0 0.72 1.02 0.36Q0.78 1.36 0 1.36T-1.02 0.36Z", "#7D6CC0"],
    ["M-0.94 0.6Q0 0.92 0.94 0.6Q0.66 1.36 0 1.36T-0.94 0.6Z", "#86E4FA"],
  ],
  light: `${oval(-0.36, -0.68, 0.32, 0.36)}${oval(0.42, 0.02, 0.17, 0.17)}${oval(-0.3, 0.98, 0.24, 0.09)}`,
};
const heart: Eye = {
  paint: [
    [
      "M0 1.08C-0.34 0.94 -1.2 0.3 -1.2 -0.36C-1.2 -1.02 -0.36 -1.24 0 -0.56C0.36 -1.24 1.2 -1.02 1.2 -0.36C1.2 0.3 0.34 0.94 0 1.08Z",
      "#FF4F7E",
    ],
  ],
  light: oval(-0.58, -0.46, 0.22, 0.24),
};
/** Brows down: the lid falls toward the middle. */
const glare =
  "M-0.78 -0.98C-0.4 -0.78 0.4 -0.5 0.8 -0.4C1.02 -0.34 1.06 -0.2 1.04 0C0.98 0.72 0.6 1.08 0 1.08S-1 0.62 -1.06 -0.4C-1.08 -0.84 -1.02 -1.08 -0.78 -0.98Z";
const glareRight =
  "M0.78 -0.98C0.4 -0.78 -0.4 -0.5 -0.8 -0.4C-1.02 -0.34 -1.06 -0.2 -1.04 0C-0.98 0.72 -0.6 1.08 0 1.08S1 0.62 1.06 -0.4C1.08 -0.84 1.02 -1.08 0.78 -0.98Z";

/** Left eye, then the right one. */
export const EYES: Record<PalFace, readonly [Eye, Eye]> = {
  half: [flat, flat],
  open: [round, round],
  smile: [{ line: arc }, { line: arc }],
  sleepy: [{ line: lid }, { line: lid }],
  wink: [round, { line: "M0.8 -0.62C0.3 -0.5 -0.4 -0.24 -0.78 0.02C-0.36 0.2 0.3 0.36 0.84 0.4" }],
  teary: [wet, wet],
  cross: [
    { ink: glare, light: oval(-0.46, -0.24, 0.2, 0.22) },
    { ink: glareRight, light: oval(-0.36, 0.06, 0.2, 0.22) },
  ],
  love: [heart, heart],
  wow: [dot, dot],
};
