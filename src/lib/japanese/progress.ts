import { z } from "zod";
import { type ReviewRating, scheduleReview } from "../fsrs";
import { lessons, studyCards } from "./curriculum";

const card = z.object({
  dueAt: z.iso.datetime(),
  stability: z.number().min(0),
  difficulty: z.number().min(0).max(10),
  scheduledDays: z.number().int().min(0).max(365),
  learningSteps: z.number().int().min(0),
  reps: z.number().int().min(0),
  lapses: z.number().int().min(0),
  state: z.number().int().min(0).max(3),
  lastReviewAt: z.iso.datetime().nullable(),
});
const week = z.number().int().min(1).max(lessons.length);
const progress = z.object({
  version: z.literal(1),
  completed: z.array(week).max(lessons.length),
  lastWeek: week,
  reviews: z.record(z.string(), card),
});
export type JapaneseProgress = z.infer<typeof progress>;
export const emptyProgress: JapaneseProgress = {
  version: 1,
  completed: [],
  lastWeek: 1,
  reviews: {},
};

export function readProgress(raw: string | null): JapaneseProgress {
  if (!raw) return emptyProgress;
  try {
    const parsed = progress.safeParse(JSON.parse(raw));
    return parsed.success
      ? { ...parsed.data, completed: [...new Set(parsed.data.completed)] }
      : emptyProgress;
  } catch {
    return emptyProgress;
  }
}

export function finishLesson(value: JapaneseProgress, week: number): JapaneseProgress {
  return {
    ...value,
    lastWeek: week,
    completed: value.completed.includes(week) ? value.completed : [...value.completed, week],
  };
}

export function resumeWeek(value: JapaneseProgress) {
  if (!value.completed.includes(value.lastWeek)) return value.lastWeek;
  return (
    lessons.find((lesson) => lesson.week > value.lastWeek && !value.completed.includes(lesson.week))
      ?.week ??
    lessons.find((lesson) => !value.completed.includes(lesson.week))?.week ??
    value.lastWeek
  );
}

export function dueCards(value: JapaneseProgress, now: number) {
  const completed = new Set(value.completed);
  return studyCards
    .filter(
      (card) =>
        completed.has(card.week) &&
        (!value.reviews[card.id] || Date.parse(value.reviews[card.id].dueAt) <= now),
    )
    .sort((a, b) => {
      const first = value.reviews[a.id];
      const second = value.reviews[b.id];
      if (first && second) return first.dueAt.localeCompare(second.dueAt);
      return Number(Boolean(second)) - Number(Boolean(first));
    });
}

export function rateCard(
  value: JapaneseProgress,
  id: string,
  rating: ReviewRating,
  at: Date,
): JapaneseProgress {
  const next = scheduleReview(value.reviews[id] ?? null, rating, at);
  return { ...value, reviews: { ...value.reviews, [id]: next.card } };
}
