/**
 * The profile pal: 몽글이, one soft squishy friend whose whole body pulls the face the student
 * picked, or the one their day asks for. It is drawn live by src/components/pal; still pictures
 * (public/pal) come from scripts/arch/pal-stills.mjs, so names here must match those files.
 */

export type PalFace =
  | "half"
  | "open"
  | "smile"
  | "sleepy"
  | "wink"
  | "teary"
  | "cross"
  | "love"
  | "wow";

export const PAL_NAME = "몽글이";
export const PAL_FACES: Record<PalFace, string> = {
  half: "심드렁",
  open: "또롱",
  smile: "히히",
  sleepy: "꾸벅",
  wink: "찡긋",
  teary: "울먹",
  cross: "불끈",
  love: "반함",
  wow: "깜짝",
};
/** The parts of a student's day that change its face, in the order a day might go. */
export const PAL_DAYS = [
  { face: "open", when: "강의 중" },
  { face: "wink", when: "공강" },
  { face: "cross", when: "시험 기간" },
  { face: "wow", when: "마감 임박" },
  { face: "love", when: "복습 연속" },
  { face: "smile", when: "다 했을 때" },
  { face: "sleepy", when: "쉬는 날" },
] as const satisfies readonly { face: PalFace; when: string }[];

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

export const PAL_TONE_KEYS = Object.keys(PAL_TONES) as PalTone[];

export const PAL_FACE_KEYS = Object.keys(PAL_FACES) as PalFace[];
/** What a student can pick. The startled face is for a poke and for deadlines. */
export const PAL_FACE_PICKS = PAL_FACE_KEYS.filter((face) => face !== "wow");

export interface Pal {
  tone: PalTone;
  /** The face it wears when the day asks for nothing else. */
  face: PalFace;
  /** Let the day change the face (see pal-day.ts). */
  auto: boolean;
}

export const DEFAULT_PAL: Pal = { tone: "mint", face: "half", auto: true };

function pick<T extends string>(table: Record<T, unknown>, value: unknown, fallback: T): T {
  return typeof value === "string" && Object.hasOwn(table, value) ? (value as T) : fallback;
}

/** Reads a stored or posted pal. Anything unknown falls back to the default, never throws. */
export function parsePal(value: unknown): Pal {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    tone: pick(PAL_TONES, raw.tone, DEFAULT_PAL.tone),
    // Every face, not only the picks: the account button reads the day's startled face through here.
    face: pick(PAL_FACES, raw.face, DEFAULT_PAL.face),
    auto: typeof raw.auto === "boolean" ? raw.auto : DEFAULT_PAL.auto,
  };
}

/** The face the day puts on the pal, and one sentence that says why. */
export interface PalDay {
  face: PalFace;
  line: string;
}

export function palFace(pal: Pal, day: PalDay | null): PalFace {
  return pal.auto && day ? day.face : pal.face;
}

export function palStill(face: PalFace, tone: PalTone, small = false): string {
  return `/pal/${face}-${tone}${small ? "-s" : ""}.webp`;
}

/** "half-mint": the pal a student chose, as the app icon and its manifest name it. */
export function palKey(pal: Pick<Pal, "tone" | "face">): string {
  const face = (PAL_FACE_PICKS as PalFace[]).includes(pal.face) ? pal.face : DEFAULT_PAL.face;
  return `${face}-${pal.tone}`;
}

export const PAL_KEYS = PAL_FACE_PICKS.flatMap((face) =>
  PAL_TONE_KEYS.map((tone) => palKey({ face, tone })),
);

/** The app icon with this pal on it (scripts/arch/pal-icons.mjs). */
export function palIcon(key: string, size: 180 | 512): string {
  return `/pal/icon/${key}-${size}.png`;
}

/**
 * iPhone and iPad show a picture of exactly the screen's size while a home screen app starts, and
 * white if there is none. Width, height and the status bar above the page in points, then pixels
 * per point. Add new devices here.
 */
type LaunchScreen = readonly [width: number, height: number, bar: number, ratio: number];
export const LAUNCH_SCREENS: readonly LaunchScreen[] = [
  [320, 568, 20, 2],
  [375, 667, 20, 2],
  [414, 736, 20, 3],
  [375, 812, 44, 3],
  [414, 896, 48, 2],
  [414, 896, 44, 3],
  [390, 844, 47, 3],
  [428, 926, 47, 3],
  [393, 852, 59, 3],
  [430, 932, 59, 3],
  [402, 874, 62, 3],
  [420, 912, 68, 3],
  [440, 956, 62, 3],
  ...[
    [744, 1133],
    [768, 1024],
    [810, 1080],
    [820, 1180],
    [834, 1112],
    [834, 1194],
    [834, 1210],
    [1024, 1366],
    [1032, 1376],
  ].flatMap(([w, h]): LaunchScreen[] => [
    [w, h, 24, 2],
    [h, w, 24, 2],
  ]),
];

export function launchImages(key: string): { url: string; media: string }[] {
  return LAUNCH_SCREENS.map(([width, height, , ratio]) => {
    const wide = width > height;
    // device-width stays the short side when an iPad is turned.
    const [w, h] = wide ? [height, width] : [width, height];
    return {
      url: `/api/launch/${key}/${width * ratio}x${height * ratio}`,
      media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: ${wide ? "landscape" : "portrait"})`,
    };
  });
}

/** Fired on window after a save, so the account button reads the new pal without a reload. */
export const PAL_SAVED_EVENT = "arch:pal-saved";
