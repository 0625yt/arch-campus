/**
 * The profile pal: a fluffy chick that squishes down and pops back up dressed for the student's day.
 * It is drawn live by src/components/pal; still pictures (public/pal) come from
 * scripts/arch/pal-stills.mjs, so names here must match those files.
 */

export type PalForm = "arch" | "coffee" | "clock" | "phones" | "flame" | "toast" | "cloud" | "star";
export type PalFace = "bright" | "smile" | "sleepy" | "wink" | "wow";

/** `when` is the part of a student's day each form stands for. */
export const PAL_FORMS: Record<PalForm, { name: string; when: string; face: PalFace }> = {
  arch: { name: "기본", when: "평소", face: "bright" },
  coffee: { name: "커피", when: "시험 기간", face: "wow" },
  clock: { name: "알람시계", when: "마감 임박", face: "wow" },
  phones: { name: "헤드폰", when: "강의 중", face: "smile" },
  flame: { name: "열공 머리띠", when: "복습 연속", face: "wink" },
  toast: { name: "식빵", when: "공강", face: "sleepy" },
  cloud: { name: "잠옷 모자", when: "쉬는 날", face: "sleepy" },
  star: { name: "별", when: "다 했을 때", face: "smile" },
};

export type PalTone = "pink" | "blue" | "yellow" | "mint" | "purple" | "sky" | "orange" | "red";

/** The wall behind the pal, its down, what it wears, and the light partner of that. */
export interface PalColors {
  wall: string;
  coat: string;
  prop: string;
  pale: string;
}

export const PAL_TONES: Record<PalTone, { name: string; colors: PalColors }> = {
  yellow: {
    name: "노랑",
    colors: { wall: "#FBDD55", coat: "#FFF6E8", prop: "#2B45E8", pale: "#FFF3D6" },
  },
  pink: {
    name: "분홍",
    colors: { wall: "#FF9DBE", coat: "#FFF3EC", prop: "#E8304F", pale: "#FFE9EF" },
  },
  blue: {
    name: "파랑",
    colors: { wall: "#5F8DFF", coat: "#FFE072", prop: "#FF5A3C", pale: "#FFF6E0" },
  },
  mint: {
    name: "민트",
    colors: { wall: "#7FDDB7", coat: "#FFF6E8", prop: "#FF7A2F", pale: "#FFF3D6" },
  },
  purple: {
    name: "보라",
    colors: { wall: "#B79BFF", coat: "#FFF4EE", prop: "#FFC928", pale: "#FFF8E0" },
  },
  sky: {
    name: "하늘",
    colors: { wall: "#86D3F8", coat: "#FFC9DA", prop: "#2B45E8", pale: "#F2F7FF" },
  },
  orange: {
    name: "주황",
    colors: { wall: "#FFA057", coat: "#FFF3DF", prop: "#0F9D78", pale: "#F1FFE9" },
  },
  red: {
    name: "빨강",
    colors: { wall: "#F4665C", coat: "#BFE3FF", prop: "#FFD23F", pale: "#FFF6E0" },
  },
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

export const DEFAULT_PAL: Pal = { form: "arch", tone: "yellow", auto: true };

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
