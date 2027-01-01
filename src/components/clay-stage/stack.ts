import type { ArchStage, ArchTone } from "@/lib/course-arch";
import type { ClayBlock } from "./scene";

/** Steps finished, or "due": every step done, but the top one is fading and wants a review. */
export type StackStage = ArchStage | "due";

const STEP_HEIGHT = 0.5;

/** A course as four slabs of glass, filled from the floor up, one for each study step. */
export function stackBlocks(id: string, tone: ArchTone, stage: StackStage): ClayBlock[] {
  const filled = stage === "due" ? 4 : stage;
  return [0, 1, 2, 3].map((step) => ({
    id: `${id}/${step}`,
    h: STEP_HEIGHT,
    tone,
    fill: stage === "due" && step === 3 ? 0.4 : step < filled ? 1 : 0,
  }));
}
