import { courseRgb } from "./course-palette";
import type { CourseStepInput } from "./course-steps";
import { deriveCourseSteps } from "./course-steps";

/** The eight stone colours we have renders for (public/arch). */
export const ARCH_TONES = {
  red: "#ff4f5e",
  orange: "#ffa024",
  yellow: "#ffc928",
  green: "#10b981",
  teal: "#14b4cc",
  blue: "#2f6bff",
  purple: "#9a6bff",
  pink: "#f25fa8",
} as const;

/** A main button in the course's colour. Light stones carry dark text so both read at 4.5:1. */
const ARCH_BUTTONS: Record<ArchTone, [fill: string, ink: string]> = {
  red: ["#d92f45", "#ffffff"],
  orange: ["#ffa733", "#3a1f00"],
  yellow: ["#ffcb33", "#352700"],
  green: ["#1cc08a", "#03291c"],
  teal: ["#22bcd3", "#03272e"],
  blue: ["#2f63f0", "#ffffff"],
  purple: ["#7c4fe8", "#ffffff"],
  pink: ["#d0337c", "#ffffff"],
};

/** CSS variables for `.stone` buttons (group.module.css). */
export function archButton(tone: ArchTone): Record<"--fill" | "--ink", string> {
  const [fill, ink] = ARCH_BUTTONS[tone];
  return { "--fill": fill, "--ink": ink };
}

export type ArchTone = keyof typeof ARCH_TONES;
/** How many of the four stones are in place. */
export type ArchStage = 0 | 1 | 2 | 3 | 4;

/** Upper hue bound of each tone, in degrees. */
const HUE_BANDS: Array<[number, ArchTone]> = [
  [20, "red"],
  [42, "orange"],
  [70, "yellow"],
  [172, "green"],
  [200, "teal"],
  [242, "blue"],
  [290, "purple"],
  [345, "pink"],
  [361, "red"],
];

/** The stone colour nearest to a course's own colour. */
export function archTone(name: string, color?: string | null): ArchTone {
  const { r, g, b } = courseRgb(name, color);
  const max = Math.max(r, g, b);
  const span = max - Math.min(r, g, b);
  if (span < 8) return "blue"; // Greys have no hue of their own.
  const sector =
    max === r ? ((g - b) / span + 6) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return HUE_BANDS.find(([limit]) => sector * 60 < limit)?.[1] ?? "red";
}

/** The course's stone colour as a hex, so its timetable blocks match its arch. */
export function archHex(name: string, color?: string | null): string {
  return ARCH_TONES[archTone(name, color)];
}

/** Stones placed so far: one for each finished study step. */
export function archStage(courseId: string, progress: CourseStepInput): ArchStage {
  return deriveCourseSteps(courseId, progress).steps.filter((step) => step.state === "done")
    .length as ArchStage;
}

const ARCH_DIR = "/arch";
const file = (name: string, small: boolean) => `${ARCH_DIR}/${name}${small ? "-s" : ""}.webp`;

/** Every stone in place. On `loose` ones a stone has lifted out, waiting to be reviewed. */
export function archFull(tone: ArchTone, small = false, loose = false): string {
  return file(loose ? `${tone}-loose` : tone, small);
}

/** All four places still empty. */
export function archEmpty(theme: "light" | "dark", small = false): string {
  return file(theme, small);
}

export type PileSize = "thin" | "mid" | "thick";

/** One stone of the review pile. Its picture has no perspective, so stones stack at any height. */
export function pileStone(tone: ArchTone, size: PileSize): string {
  return file(`pile-${tone}-${size}`, false);
}

/** A class in the timetable: the middle of the picture stretches to the class's length. */
export function keyStone(tone: ArchTone | "plain" | "plain-dark"): string {
  return file(`key-${tone}`, false);
}

/** Uncovers the first `stage` stones of a finished arch. */
export function archMask(stage: 1 | 2 | 3, small = false): string {
  return file(`upto-${stage}`, small);
}

/** Uncovers only stone `n`, for the moment it lands. */
export function stoneMask(n: 1 | 2 | 3 | 4, small = false): string {
  return file(n === 1 ? "upto-1" : `stone-${n}`, small);
}

/** Arches in one row: at most `most`, filled evenly so none is left alone on the last row. */
export function shelfColumns(count: number, most = 5): number {
  return Math.ceil(count / Math.max(1, Math.ceil(count / most)));
}
