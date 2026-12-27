/**
 * The profile pal: a soft jelly friend that melts and turns into whatever the student's day is.
 * It is drawn live by src/components/pal; still pictures (public/pal) come from
 * scripts/arch/pal-stills.mjs, so names here must match those files.
 */

export type PalForm = "arch" | "coffee" | "clock" | "phones" | "flame" | "toast" | "cloud" | "star";
export type PalFace = "bright" | "smile" | "sleepy" | "wink" | "wow";

/** `when` is the part of a student's day each form stands for. */
export const PAL_FORMS: Record<PalForm, { name: string; when: string; face: PalFace }> = {
  arch: { name: "아치", when: "평소", face: "bright" },
  coffee: { name: "커피", when: "시험 기간", face: "wow" },
  clock: { name: "알람시계", when: "마감 임박", face: "wow" },
  phones: { name: "헤드폰", when: "강의 중", face: "smile" },
  flame: { name: "불꽃", when: "복습 연속", face: "wink" },
  toast: { name: "식빵", when: "공강", face: "sleepy" },
  cloud: { name: "구름", when: "쉬는 날", face: "sleepy" },
  star: { name: "별", when: "다 했을 때", face: "smile" },
};

export type PalTone = "pink" | "blue" | "yellow" | "mint" | "purple" | "sky" | "orange" | "red";

/** Two colours that melt into each other, top then bottom. */
export const PAL_TONES: Record<PalTone, { name: string; colors: readonly [string, string] }> = {
  pink: { name: "분홍 살구", colors: ["#FF9CC2", "#FFC7A8"] },
  blue: { name: "파랑 보라", colors: ["#7FA6FF", "#B9A8FF"] },
  yellow: { name: "노랑 살구", colors: ["#FFD45E", "#FFB08A"] },
  mint: { name: "민트 하늘", colors: ["#6FDDB0", "#A9E8F2"] },
  purple: { name: "보라 분홍", colors: ["#B79CFF", "#FFB3DC"] },
  sky: { name: "하늘 보라", colors: ["#6BCDF5", "#A8B6FF"] },
  orange: { name: "주황 노랑", colors: ["#FFB27A", "#FFD98A"] },
  red: { name: "빨강 살구", colors: ["#FF8A80", "#FFB48F"] },
};

export const PAL_FORM_KEYS = Object.keys(PAL_FORMS) as PalForm[];
export const PAL_TONE_KEYS = Object.keys(PAL_TONES) as PalTone[];

export interface Pal {
  /** What it looks like when the day asks for nothing else. */
  form: PalForm;
  tone: PalTone;
  /** Let the day change the form (see pal-day.ts). */
  auto: boolean;
}

export const DEFAULT_PAL: Pal = { form: "arch", tone: "pink", auto: true };

function pick<T extends string>(table: Record<T, unknown>, value: unknown, fallback: T): T {
  return typeof value === "string" && Object.hasOwn(table, value) ? (value as T) : fallback;
}

/** Reads a stored or posted pal. Anything unknown falls back to the default, never throws. */
export function parsePal(value: unknown): Pal {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    form: pick(PAL_FORMS, raw.form, DEFAULT_PAL.form),
    tone: pick(PAL_TONES, raw.tone, DEFAULT_PAL.tone),
    auto: typeof raw.auto === "boolean" ? raw.auto : DEFAULT_PAL.auto,
  };
}

/** What the day turns the pal into, and one sentence that says why. */
export interface PalDay {
  form: PalForm;
  line: string;
}

export function palForm(pal: Pal, day: PalDay | null): PalForm {
  return pal.auto && day ? day.form : pal.form;
}

export function palStill(form: PalForm, tone: PalTone, small = false): string {
  return `/pal/${form}-${tone}${small ? "-s" : ""}.webp`;
}

/** Fired on window after a save, so the account button reads the new pal without a reload. */
export const PAL_SAVED_EVENT = "arch:pal-saved";
