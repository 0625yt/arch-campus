/**
 * The profile pal: a soft clay friend each student shapes for their profile.
 * Pictures come from scripts/arch/pal.py (public/pal), one layer per part, stacked in this order:
 * body, face, hat, thing beside it. Names here must match the script.
 */

export const PAL_SHAPES = { key: "쐐기돌", pebble: "몽돌", tall: "길쭉돌" } as const;
export const PAL_TONES = {
  red: "빨강",
  orange: "주황",
  yellow: "노랑",
  green: "초록",
  teal: "청록",
  blue: "파랑",
  purple: "보라",
  pink: "분홍",
} as const;
export const PAL_FACES = {
  smile: "웃는 눈",
  round: "동그란 눈",
  sleepy: "졸린 눈",
  wink: "윙크",
} as const;
export const PAL_HATS = {
  none: "없음",
  sprout: "새싹",
  ribbon: "리본",
  phones: "헤드폰",
  cap: "학사모",
} as const;
export const PAL_ITEMS = { none: "없음", books: "책 더미", coffee: "커피" } as const;

export type PalShape = keyof typeof PAL_SHAPES;
export type PalTone = keyof typeof PAL_TONES;
export type PalFace = keyof typeof PAL_FACES;
export type PalHat = keyof typeof PAL_HATS;
export type PalItem = keyof typeof PAL_ITEMS;

export interface Pal {
  shape: PalShape;
  tone: PalTone;
  face: PalFace;
  hat: PalHat;
  item: PalItem;
  /** Let the day pick the face (see palMood). */
  auto: boolean;
}

export const DEFAULT_PAL: Pal = {
  shape: "key",
  tone: "blue",
  face: "smile",
  hat: "sprout",
  item: "none",
  auto: true,
};

/** Hats and things a student earns by studying. Everything else is free from the start. */
export type PalReward = "phones" | "cap" | "books" | "coffee";

export const PAL_REWARDS: Record<PalReward, { how: string; short: string }> = {
  phones: { how: "강의를 3번 녹음하면 받아요.", short: "녹음 3번" },
  cap: { how: "과목 아치 하나를 다 쌓으면 받아요.", short: "아치 하나 완성" },
  books: { how: "7일 이어서 복습하면 받아요.", short: "복습 7일" },
  coffee: { how: "과제 마감 3개를 지나면 받아요.", short: "마감 3개" },
};

export function isReward(value: string): value is PalReward {
  return value in PAL_REWARDS;
}

export interface PalStats {
  recordings: number;
  /** Courses whose four study steps are all done. */
  finishedArches: number;
  /** Days in a row with at least one review, ending today or yesterday. */
  reviewStreak: number;
  /** Assignment, presentation and exam dates that have passed. */
  pastDeadlines: number;
}

export function earnedRewards(stats: PalStats): Set<PalReward> {
  const earned = new Set<PalReward>();
  if (stats.recordings >= 3) earned.add("phones");
  if (stats.finishedArches >= 1) earned.add("cap");
  if (stats.reviewStreak >= 7) earned.add("books");
  if (stats.pastDeadlines >= 3) earned.add("coffee");
  return earned;
}

function pick<T extends string>(table: Record<T, string>, value: unknown, fallback: T): T {
  return typeof value === "string" && Object.hasOwn(table, value) ? (value as T) : fallback;
}

/** Reads a stored or posted pal. Anything unknown falls back to the default, never throws. */
export function parsePal(value: unknown): Pal {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    shape: pick(PAL_SHAPES, raw.shape, DEFAULT_PAL.shape),
    tone: pick(PAL_TONES, raw.tone, DEFAULT_PAL.tone),
    face: pick(PAL_FACES, raw.face, DEFAULT_PAL.face),
    hat: pick(PAL_HATS, raw.hat, DEFAULT_PAL.hat),
    item: pick(PAL_ITEMS, raw.item, DEFAULT_PAL.item),
    auto: typeof raw.auto === "boolean" ? raw.auto : DEFAULT_PAL.auto,
  };
}

/** A reward the student has not earned yet is taken off rather than shown. */
export function wearable(pal: Pal, earned: Set<PalReward>): Pal {
  return {
    ...pal,
    hat: isReward(pal.hat) && !earned.has(pal.hat) ? "none" : pal.hat,
    item: isReward(pal.item) && !earned.has(pal.item) ? "none" : pal.item,
  };
}

export interface PalDay {
  /** Hour of the day in Korea, 0 to 23. */
  hour: number;
  /** An assignment, presentation or exam within the next 24 hours. */
  deadlineSoon: boolean;
  /** Reviewed today and nothing is due now. */
  doneToday: boolean;
}

/** The face the day gives when auto is on; otherwise the one the student chose. */
export function palMood(pal: Pal, day: PalDay | null): PalFace {
  if (!pal.auto || !day) return pal.face;
  if (day.hour >= 1 && day.hour < 5) return "sleepy";
  if (day.deadlineSoon) return "round";
  if (day.doneToday) return "smile";
  return pal.face;
}

/** One sentence for the face the day picked, so the change does not look random. */
export function palMoodLine(pal: Pal, day: PalDay | null): string | null {
  if (!pal.auto || !day) return null;
  const mood = palMood(pal, day);
  if (mood === pal.face && !day.doneToday) return null;
  if (day.hour >= 1 && day.hour < 5) return "새벽이라 졸려 해요.";
  if (day.deadlineSoon) return "마감이 하루 안에 있어서 눈이 동그래졌어요.";
  if (day.doneToday) return "오늘 복습을 다 해서 웃고 있어요.";
  return null;
}

export function palLayers(pal: Pal, face: PalFace, small = false): string[] {
  const s = small ? "-s" : "";
  const layers = [
    `/pal/${pal.shape}-${pal.tone}${s}.webp`,
    `/pal/${pal.shape}-face-${face}${s}.webp`,
  ];
  if (pal.hat !== "none") layers.push(`/pal/${pal.shape}-hat-${pal.hat}${s}.webp`);
  if (pal.item !== "none") layers.push(`/pal/${pal.shape}-item-${pal.item}${s}.webp`);
  return layers;
}

/** Days in a row with a review, counted back from today (or from yesterday if none today). */
export function reviewStreak(days: Set<string>, today: string): number {
  const step = (key: string) => {
    const d = new Date(`${key}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
  };
  let at = days.has(today) ? today : step(today);
  let count = 0;
  while (days.has(at)) {
    count += 1;
    at = step(at);
  }
  return count;
}

/** Fired on window after a save, so the account button shows the new pal without a reload. */
export const PAL_SAVED_EVENT = "arch:pal-saved";
