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

/** An unstarted arch has no colour; a finished one looks the same on dark paper. */
export function archImage(
  tone: ArchTone,
  stage: ArchStage,
  theme: "light" | "dark",
  small = false,
): string {
  const file = stage === 0 ? `${theme}-0` : stage === 4 ? `${tone}-4` : `${theme}-${tone}-${stage}`;
  return `/arch/${file}${small ? "-s" : ""}.webp`;
}
