/**
 * The profile pal: a soft squishy friend that melts and turns into whatever the student's day is.
 * It is drawn live by src/components/pal; still pictures (public/pal) come from
 * scripts/arch/pal-stills.mjs, so names here must match those files.
 */

export type PalForm = "arch" | "coffee" | "clock" | "phones" | "flame" | "toast" | "cloud" | "star";
export type PalFace =
  | "half"
  | "open"
  | "smile"
  | "sleepy"
  | "wink"
  | "wow"
  | "cross"
  | "teary"
  | "love";

/**
 * `when` is the part of a student's day each form stands for; `face` is how it feels about it,
 * shown while the student leaves the face to the pal.
 */
export const PAL_FORMS: Record<PalForm, { name: string; when: string; face: PalFace }> = {
  arch: { name: "몽글이", when: "평소", face: "half" },
  coffee: { name: "커피", when: "시험 기간", face: "cross" },
  clock: { name: "알람시계", when: "마감 임박", face: "wow" },
  phones: { name: "헤드폰", when: "강의 중", face: "half" },
  flame: { name: "불꽃", when: "복습 연속", face: "wink" },
  toast: { name: "식빵", when: "공강", face: "sleepy" },
  cloud: { name: "구름", when: "쉬는 날", face: "sleepy" },
  star: { name: "별", when: "다 했을 때", face: "smile" },
};

export const PAL_FACES: Record<PalFace, string> = {
  half: "심드렁",
  open: "또롱",
  smile: "히히",
  sleepy: "꾸벅",
  wink: "찡긋",
  teary: "울먹",
  wow: "깜짝",
  cross: "불끈",
  love: "반함",
};

export type PalTone = "mint" | "pink" | "yellow" | "green" | "purple" | "blue";

/** Three colours that run into each other from top to bottom. */
export type PalColors = readonly [string, string, string];
export const PAL_TONES: Record<PalTone, { name: string; colors: PalColors }> = {
  mint: { name: "민트 라벤더", colors: ["#A2FBE9", "#B4E4FF", "#B5B8FD"] },
  pink: { name: "복숭아", colors: ["#FFDECD", "#FFC1BF", "#FF9FB4"] },
  yellow: { name: "레몬", colors: ["#FFF6AE", "#FFE98F", "#FBC868"] },
  green: { name: "연두 바다", colors: ["#E4FFB4", "#BDF3A4", "#77D8AC"] },
  purple: { name: "연보라", colors: ["#F1D8FF", "#E0C6FF", "#C0A4FD"] },
  blue: { name: "하늘", colors: ["#BFE9FF", "#A0D0FF", "#83A5FE"] },
};

export const PAL_FORM_KEYS = Object.keys(PAL_FORMS) as PalForm[];
export const PAL_TONE_KEYS = Object.keys(PAL_TONES) as PalTone[];

export const PAL_FACE_KEYS = Object.keys(PAL_FACES) as PalFace[];

export interface Pal {
  /** What it looks like when the day asks for nothing else. */
  form: PalForm;
  tone: PalTone;
  /** Always this face, or null to let each form wear its own. */
  face: PalFace | null;
  /** Let the day change the form (see pal-day.ts). */
  auto: boolean;
}

export const DEFAULT_PAL: Pal = { form: "arch", tone: "mint", face: null, auto: true };

function pick<T extends string, F>(table: Record<T, unknown>, value: unknown, fallback: F): T | F {
  return typeof value === "string" && Object.hasOwn(table, value) ? (value as T) : fallback;
}

/** Reads a stored or posted pal. Anything unknown falls back to the default, never throws. */
export function parsePal(value: unknown): Pal {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    form: pick(PAL_FORMS, raw.form, DEFAULT_PAL.form),
    tone: pick(PAL_TONES, raw.tone, DEFAULT_PAL.tone),
    face: pick(PAL_FACES, raw.face, DEFAULT_PAL.face),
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
