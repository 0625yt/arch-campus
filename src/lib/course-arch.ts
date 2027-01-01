import { courseRgb } from "./course-palette";
import type { CourseStepInput } from "./course-steps";
import { deriveCourseSteps } from "./course-steps";

/** The eight block colours (drawn live by components/clay-stage, as pictures in public/clay). */
export const ARCH_TONES = {
  red: "#f67878",
  orange: "#f8a650",
  yellow: "#f4d25c",
  green: "#61d19a",
  teal: "#5dcce2",
  blue: "#6d98f5",
  purple: "#b499ef",
  pink: "#f290c0",
} as const;

/** Text on each stone, 5:1 or more on its colour. */
export const ARCH_INKS: Record<ArchTone, string> = {
  red: "#430009",
  orange: "#371c00",
  yellow: "#332500",
  green: "#02281b",
  teal: "#01262d",
  blue: "#06184a",
  purple: "#1c0a4a",
  pink: "#430021",
};

/** A main button in the course's colour: CSS variables for `.stone` buttons (group.module.css). */
export function archButton(tone: ArchTone): Record<"--fill" | "--ink", string> {
  return { "--fill": ARCH_TONES[tone], "--ink": ARCH_INKS[tone] };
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
