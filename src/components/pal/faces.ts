import type { PalFace } from "@/lib/pal";

/**
 * The eyes are the whole face. Each is drawn in a box from -1.6 to 1.6, y down, for the left eye;
 * the live pal prints the same paths on its skin that the still pictures lay on top.
 */
export interface Eye {
  /** Filled in ink. */
  ink?: string;
  /** Filled over the ink, each in its own colour. */
  paint?: readonly (readonly [path: string, color: string])[];
  /** Drawn as a round-ended ink line. */
  line?: string;
  /** Filled in white. */
  light?: string;
}
export const EYE_INK = "#251E29";
export const EYE_LINE = 0.48;

const oval = (x: number, y: number, a: number, b: number) =>
  `M${x - a} ${y}a${a} ${b} 0 1 0 ${2 * a} 0a${a} ${b} 0 1 0 ${-2 * a} 0Z`;
const round: Eye = { ink: oval(0, 0, 0.92, 1.46), light: oval(-0.32, -0.76, 0.21, 0.24) };
const flat: Eye = {
  ink: "M-0.93 -0.98H0.93Q1 -0.98 1 -0.9V-0.35C1 0.6 0.62 1.04 0 1.04S-1 0.6 -1 -0.35V-0.9Q-1 -0.98 -0.93 -0.98Z",
  light: oval(-0.43, -0.57, 0.19, 0.22),
};
const arc = "M-0.88 0.5C-0.55 -0.62 0.55 -0.62 0.88 0.5";
const lid = "M-0.82 -0.08Q0 0.2 0.82 -0.08";
const dot: Eye = { ink: oval(0, 0, 0.62, 0.72), light: oval(-0.2, -0.26, 0.17, 0.2) };
/** Tears well up to a line across the lower half. */
const wet: Eye = {
  ink: oval(0, 0, 1.08, 1.42),
  paint: [
    ["M-1.07 0.2Q0 0.5 1.07 0.2Q1.06 0.4 1 0.56Q0 0.8 -1 0.56Q-1.06 0.4 -1.07 0.2Z", "#7562B4"],
    ["M-1 0.53Q0 0.77 1 0.53Q0.72 1.42 0 1.42T-1 0.53Z", "#6FDDF7"],
  ],
  light: `${oval(-0.42, -0.8, 0.26, 0.32)}${oval(0.48, 0.12, 0.15, 0.15)}${oval(-0.5, 0.78, 0.26, 0.08)}`,
};
const heart: Eye = {
  paint: [
    [
      "M0 1.05C-0.7 0.55 -1.15 0.1 -1.15 -0.4C-1.15 -1.12 -0.28 -1.22 0 -0.55C0.28 -1.22 1.15 -1.12 1.15 -0.4C1.15 0.1 0.7 0.55 0 1.05Z",
      "#F23D6D",
    ],
  ],
  light: oval(-0.55, -0.5, 0.2, 0.24),
};

/** Left eye, then the right one. */
export const EYES: Record<PalFace, readonly [Eye, Eye]> = {
  half: [flat, flat],
  open: [round, round],
  smile: [{ line: arc }, { line: arc }],
  sleepy: [{ line: lid }, { line: lid }],
  wink: [round, { line: "M0.86 -0.74L-0.8 0.16L0.88 0.28" }],
  teary: [wet, wet],
  love: [heart, heart],
  wow: [dot, dot],
  cross: [
    {
      ink: "M-0.98 -0.98L0.94 -0.36Q1 -0.33 1 -0.26V0.1C1 0.78 0.6 1.12 0 1.12S-1 0.78 -1 0.1V-0.94Z",
      light: oval(-0.5, -0.34, 0.19, 0.25),
    },
    {
      ink: "M0.98 -0.98L-0.94 -0.36Q-1 -0.33 -1 -0.26V0.1C-1 0.78 -0.6 1.12 0 1.12S1 0.78 1 0.1V-0.94Z",
      light: oval(-0.4, 0.02, 0.19, 0.25),
    },
  ],
};
