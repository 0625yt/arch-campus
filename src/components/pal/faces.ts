import type { PalFace } from "@/lib/pal";

/**
 * The eyes are the whole face. Each is drawn in a box from -1.5 to 1.5, y down, for the left eye;
 * the live pal prints the same paths on its skin that the still pictures lay on top.
 */
export interface Eye {
  /** Filled in ink. */
  ink?: string;
  /** What `ink` is filled with instead. */
  tint?: string;
  /** Drawn as a round-ended ink line. */
  line?: string;
  /** Filled in white. */
  light?: string;
}
export const EYE_INK = "#332B33";
export const EYE_LINE = 0.42;

const oval = (x: number, y: number, a: number, b: number) =>
  `M${x - a} ${y}a${a} ${b} 0 1 0 ${2 * a} 0a${a} ${b} 0 1 0 ${-2 * a} 0Z`;
const glint = oval(-0.5, -0.55, 0.2, 0.28);
const arc = "M-0.9 0.42C-0.6 -0.5 0.6 -0.5 0.9 0.42";
const lid = "M-0.95 -0.2C-0.6 0.62 0.6 0.62 0.95 -0.2";
const round = { ink: oval(0, 0, 0.92, 1.16), light: oval(-0.32, -0.5, 0.26, 0.34) };

const heart = {
  ink: "M0 1.05C-0.7 0.55 -1.15 0.1 -1.15 -0.4C-1.15 -1.12 -0.28 -1.22 0 -0.55C0.28 -1.22 1.15 -1.12 1.15 -0.4C1.15 0.1 0.7 0.55 0 1.05Z",
  tint: "#F23D6D",
  light: oval(-0.55, -0.5, 0.2, 0.24),
};

/** Left eye, then the right one. */
export const EYES: Record<PalFace, readonly [Eye, Eye]> = {
  half: [
    {
      ink: "M-0.93 -0.92H0.93Q1 -0.92 1 -0.84V0C1 0.76 0.6 1.12 0 1.12S-1 0.76 -1 0V-0.84Q-1 -0.92 -0.93 -0.92Z",
      light: glint,
    },
    {
      ink: "M-0.93 -0.92H0.93Q1 -0.92 1 -0.84V0C1 0.76 0.6 1.12 0 1.12S-1 0.76 -1 0V-0.84Q-1 -0.92 -0.93 -0.92Z",
      light: glint,
    },
  ],
  open: [round, round],
  smile: [{ line: arc }, { line: arc }],
  love: [heart, heart],
  wink: [round, { line: arc }],
  sleepy: [{ line: lid }, { line: lid }],
  wow: [
    { ink: oval(0, 0, 0.62, 0.72), light: oval(-0.2, -0.26, 0.17, 0.2) },
    { ink: oval(0, 0, 0.62, 0.72), light: oval(-0.2, -0.26, 0.17, 0.2) },
  ],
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
  teary: [
    {
      ink: oval(0, 0, 1.1, 1.22),
      light: `${oval(-0.38, -0.46, 0.36, 0.42)}${oval(0.42, 0.5, 0.2, 0.22)}${oval(-0.3, 0.72, 0.42, 0.16)}`,
    },
    {
      ink: oval(0, 0, 1.1, 1.22),
      light: `${oval(-0.38, -0.46, 0.36, 0.42)}${oval(0.42, 0.5, 0.2, 0.22)}${oval(-0.3, 0.72, 0.42, 0.16)}`,
    },
  ],
};
