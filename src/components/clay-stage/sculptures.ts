import type { ArchTone } from "@/lib/course-arch";
import type { ClayPiece } from "./scene";

/** A small object of a few slabs for each tool, named after the last part of its address. */
export const SCULPTURES: Record<string, { tone: ArchTone; pieces: ClayPiece[] }> = {
  assignment: {
    tone: "blue",
    pieces: [
      [0.3, 2, 0, 0.15, 0, 0.1],
      [0.3, 2, 0.04, 0.48, 0, -0.12],
      [0.3, 2, -0.03, 0.81, 0, 0.16],
    ],
  },
  "assignment-chat": {
    tone: "blue",
    pieces: [
      [0.4, 1.5, -0.25, 0.95, -0.2, 0, 1.45],
      [0.4, 1.05, 0.5, 0.52, 0.55, 0, 1.45, true],
    ],
  },
  "report-checklist": {
    tone: "blue",
    pieces: [
      [0.3, 2.1, 0, 0.15, 0],
      [0.45, 0.75, -0.55, 0.55, -0.55],
      [0.45, 0.75, 0.55, 0.55, -0.55],
      [0.45, 0.75, -0.55, 0.55, 0.55],
      [0.45, 0.75, 0.55, 0.55, 0.55, 0, 0, true],
    ],
  },
  "report-structure": {
    tone: "blue",
    pieces: [
      [0.45, 2.1, 0, 0.23, 0],
      [0.45, 1.45, 0, 0.7, 0],
      [0.45, 0.85, 0, 1.17, 0],
    ],
  },
  "submission-review": {
    tone: "blue",
    pieces: [
      [0.3, 2, 0, 0.15, 0],
      [0.3, 2, 0, 0.48, 0, 0, 0, true],
      [0.55, 0.95, 0.45, 0.93, 0.45, 0.3],
    ],
  },
  "book-review": {
    tone: "blue",
    pieces: [
      [0.24, 1.9, 0, 0.12, 0],
      [0.5, 1.7, 0.04, 0.5, 0, 0, 0, true],
      [0.24, 1.9, 0, 0.88, 0],
    ],
  },
  presentation: {
    tone: "orange",
    pieces: [
      [0.3, 1.6, 0, 0.15, 0.1],
      [0.36, 1.9, 0, 1.25, -0.1, 0, 1.4],
    ],
  },
  plans: {
    tone: "pink",
    pieces: [
      [0.5, 0.95, -0.7, 0.25, 0.5],
      [1, 0.95, 0.1, 0.5, 0.1],
      [1.5, 0.95, 0.8, 0.75, -0.5],
    ],
  },
  "exam-cram": {
    tone: "pink",
    pieces: [
      [0.5, 1.9, 0, 0.25, 0],
      [0.5, 0.9, 0, 0.77, 0, 0.4, 0, true],
      [0.5, 1.9, 0, 1.29, 0],
    ],
  },
  record: {
    tone: "red",
    pieces: [
      [0.5, 2, 0, 0.25, 0, 0, 0, true],
      [0.55, 1.15, 0, 0.8, 0],
    ],
  },
  custom: {
    tone: "teal",
    pieces: [
      [0.85, 0.95, -0.52, 0.43, -0.52],
      [0.85, 0.95, 0.52, 0.43, -0.52, 0, 0, true],
      [0.85, 0.95, -0.52, 0.43, 0.52],
      [0.85, 0.95, 0.62, 0.75, 0.62, 0.5],
    ],
  },
};
