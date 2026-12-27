import type { PalFace } from "@/lib/pal";

/**
 * 몽글이 as a signed distance field (negative inside), z up, standing on z = 0 and looking toward
 * -y. Every face has a pose of its own, so a mood runs through the whole body and not only the
 * eyes; all poses share one build, so any of them can flow into any other.
 */

/** Height of the eyes, half the space between them, how big they are, and how tall the body is. */
export interface Face {
  eye: number;
  gap: number;
  size: number;
  tall: number;
}
export type Field = (x: number, y: number, z: number) => number;
interface Pose extends Face {
  /** Width and height of the belly; 1 is at rest. */
  belly: readonly [w: number, h: number];
  /** The big ear: where its middle is, how far it tips to the right in degrees, half its length. */
  ear: readonly [x: number, z: number, tip: number, long: number];
  /** The small ear: where its round end is, and how big that is. */
  nub: readonly [x: number, z: number, r: number];
  /** How much the cheeks push up under the eyes, 0 to 1. */
  cheek: number;
}

export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const join = (a: number, b: number, k: number): number => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b * (1 - h) + a * h - k * h * (1 - h);
};
const meet = (a: number, b: number, k: number): number => -join(-a, -b, k);
// Math.hypot is several times slower, and this runs a quarter of a million times per pose.
const length = (x: number, y: number, z: number): number => Math.sqrt(x * x + y * y + z * z);
const egg = (
  x: number,
  y: number,
  z: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
): number => {
  x = (x - cx) / rx;
  y = (y - cy) / ry;
  z = (z - cz) / rz;
  const k0 = length(x, y, z),
    k1 = length(x / rx, y / ry, z / rz) + 1e-6;
  return (k0 * (k0 - 1)) / k1;
};
const stand = (d: number, z: number): number => meet(d, -z, 0.2);

const REST: Pose = {
  eye: 0.76,
  gap: 0.194,
  size: 0.098,
  tall: 1.86,
  belly: [1, 1],
  ear: [-0.2, 1.14, 27, 0.75],
  nub: [0.55, 1.17, 0.35],
  cheek: 0,
};

export const POSES: Record<PalFace, Pose> = {
  half: REST,
  // Ears up, listening.
  open: {
    ...REST,
    eye: 0.82,
    tall: 1.98,
    belly: [0.95, 1.05],
    ear: [-0.26, 1.24, 14, 0.76],
    nub: [0.5, 1.33, 0.34],
  },
  // Squeezed down by a laugh, cheeks and ears out.
  smile: {
    ...REST,
    eye: 0.74,
    tall: 1.76,
    belly: [1.06, 0.95],
    ear: [-0.32, 1.09, 14, 0.7],
    nub: [0.66, 1.12, 0.36],
    cheek: 1,
  },
  // Melting where it sits; the big ear has flopped over.
  sleepy: {
    ...REST,
    eye: 0.58,
    tall: 1.42,
    belly: [1.12, 0.8],
    ear: [-0.18, 0.86, 58, 0.74],
    nub: [0.7, 0.78, 0.33],
    cheek: 0.5,
  },
  // One ear dips with the closed eye.
  wink: {
    ...REST,
    tall: 1.9,
    belly: [0.99, 1],
    ear: [-0.24, 1.18, 18, 0.76],
    nub: [0.68, 1.0, 0.35],
    cheek: 0.6,
  },
  // Everything hangs.
  teary: {
    ...REST,
    eye: 0.7,
    size: 0.106,
    tall: 1.62,
    belly: [1.02, 0.96],
    ear: [-0.16, 0.98, 46, 0.72],
    nub: [0.74, 0.9, 0.31],
    cheek: 0.3,
  },
  // Puffed up, ears pressed together.
  cross: {
    ...REST,
    eye: 0.78,
    tall: 1.74,
    belly: [1.07, 1.06],
    ear: [-0.26, 1.14, 34, 0.64],
    nub: [0.54, 1.22, 0.32],
    cheek: 0.8,
  },
  // Two ears of one height, like the top of a heart.
  love: {
    ...REST,
    eye: 0.78,
    size: 0.112,
    tall: 1.76,
    belly: [1, 1.02],
    ear: [-0.36, 1.16, 4, 0.62],
    nub: [0.42, 1.26, 0.46],
    cheek: 0.7,
  },
  // Stretched thin with fright.
  wow: {
    ...REST,
    eye: 0.88,
    tall: 2.0,
    belly: [0.88, 1.1],
    ear: [-0.24, 1.28, 6, 0.74],
    nub: [0.42, 1.44, 0.31],
  },
};

export function fieldOf({ belly: [w, h], ear, nub, cheek, eye, gap }: Pose): Field {
  const tip = (ear[2] * Math.PI) / 180,
    c = Math.cos(tip),
    s = Math.sin(tip),
    ax = 0.42 * w,
    az = 0.7 * h,
    dx = nub[0] - ax,
    dz = nub[1] - az;
  return (x, y, z) => {
    let d = egg(x, y, z, 0, 0, 0.62 * h, 0.98 * w, 0.76 * w, 0.68 * h);
    // The big ear grows out of the belly without a seam; only the fold by the small one is tight.
    const u = x - ear[0],
      v = z - ear[1];
    d = join(d, egg(u * c - v * s, y + 0.05, u * s + v * c, 0, 0, 0, 0.5, 0.48, ear[3]), 0.16);
    const q = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    d = join(d, length(x - ax - dx * q, y - 0.03, z - az - dz * q) - mix(0.38, nub[2], q), 0.085);
    // Cheeks are a swelling of the skin, never a bump on it.
    if (cheek)
      for (const side of [-1, 1])
        d = join(
          d,
          egg(x, y, z, side * (gap + 0.22), -0.4 * w, eye - 0.17, 0.36, 0.3 * w, 0.3) + 0.03,
          0.3 * cheek,
        );
    return stand(d, z);
  };
}

/** What the pal melts into while a finger stays on it. */
export const PUDDLE: Field = (x, y, z) => stand(egg(x, y, z, 0, 0, 0.24, 1.05, 0.82, 0.36), z);
export const PUDDLE_FACE: Face = { eye: 0.3, gap: 0.2, size: 0.09, tall: 0.62 };
