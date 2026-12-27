import type { PalForm } from "@/lib/pal";
import type { Vec3 } from "./vec";

/**
 * The pal is one fluffy chick. A form is what it wears or holds and how it carries its wings, never
 * another body. Every shape is a signed distance field (negative inside), z up, standing on z = 0
 * and looking toward -y, so two poses can be blended into each other.
 */

/** Height of the eyes, half the space between them, and how big they are. */
export interface Face {
  eye: number;
  gap: number;
  size: number;
}
export type Field = (x: number, y: number, z: number) => number;
/** "prop" is the student's accent colour and "pale" its light partner; otherwise "#rrggbb". */
export type Tint = "prop" | "pale" | `#${string}`;
/** One thing the pal wears or holds, modelled around its own middle at a handy size. */
export interface Prop {
  field: Field;
  tint: Tint;
  at: Vec3;
  size: number;
}
export interface FormSpec extends Face {
  /** The feathered body in this form's pose. */
  field: Field;
  props: Prop[];
}

export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const join = (a: number, b: number, k: number): number => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b * (1 - h) + a * h - k * h * (1 - h);
};
const meet = (a: number, b: number, k: number): number => -join(-a, -b, k);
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
  const k0 = Math.hypot(x, y, z),
    k1 = Math.hypot(x / rx, y / ry, z / rz) + 1e-6;
  return (k0 * (k0 - 1)) / k1;
};
const rod = (
  x: number,
  y: number,
  z: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  r: number,
): number => {
  const dx = bx - ax,
    dy = by - ay,
    dz = bz - az;
  const h = clamp(
    ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz),
    0,
    1,
  );
  return Math.hypot(x - ax - dx * h, y - ay - dy * h, z - az - dz * h) - r;
};
const slab = (
  x: number,
  y: number,
  z: number,
  cx: number,
  cy: number,
  cz: number,
  hx: number,
  hy: number,
  hz: number,
  r: number,
): number => {
  const a = Math.abs(x - cx) - hx + r,
    b = Math.abs(y - cy) - hy + r,
    c = Math.abs(z - cz) - hz + r;
  return (
    Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r
  );
};
const drum = (
  x: number,
  y: number,
  z: number,
  r: number,
  z0: number,
  z1: number,
  soft: number,
): number => {
  // An upright cylinder with a soft rim.
  const a = Math.hypot(x, y) - r + soft,
    b = Math.abs(z - (z0 + z1) / 2) - (z1 - z0) / 2 + soft;
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - soft;
};
const stand = (d: number, z: number): number => meet(d, -z, 0.2);

type Arm = readonly [number, number, number, number, number, number];
const DOWN: Arm = [0.7, -0.3, 0.7, 0.88, -0.4, 0.48];
const WAVE: Arm = [0.74, -0.24, 0.72, 0.99, -0.34, 0.98];
const HUG: Arm = [0.66, -0.44, 0.62, 0.35, -0.9, 0.44];
const CHEER: Arm = [0.7, -0.2, 0.78, 0.97, -0.26, 1.14];

/** One chick: a round head sunk into a rounder belly, two stubby wings and a curl on top. */
const chick =
  (left: Arm, right: Arm, curl = true): Field =>
  (x, y, z) => {
    let d = join(
      egg(x, y, z, 0, 0, 0.56, 0.84, 0.72, 0.56),
      egg(x, y, z, 0, -0.03, 0.98, 0.7, 0.62, 0.56),
      0.32,
    );
    for (const [side, [ax, ay, az, bx, by, bz]] of [
      [-1, left],
      [1, right],
    ] as const) {
      const u = x * side,
        q = clamp(
          ((u - ax) * (bx - ax) + (y - ay) * (by - ay) + (z - az) * (bz - az)) /
            ((bx - ax) ** 2 + (by - ay) ** 2 + (bz - az) ** 2),
          0,
          1,
        );
      d = join(
        d,
        Math.hypot(u - mix(ax, bx, q), y - mix(ay, by, q), z - mix(az, bz, q)) - mix(0.13, 0.15, q),
        0.06,
      );
    }
    if (curl) {
      const lock = Math.min(
        rod(x, y, z, 0.06, -0.1, 1.46, -0.08, -0.14, 1.64, 0.1),
        rod(x, y, z, -0.08, -0.14, 1.64, 0.0, -0.2, 1.78, 0.09),
        rod(x, y, z, 0.0, -0.2, 1.78, 0.15, -0.27, 1.77, 0.07),
        rod(x, y, z, 0.15, -0.27, 1.77, 0.19, -0.31, 1.67, 0.045),
      );
      d = join(d, lock, 0.1);
    }
    return stand(d, z);
  };
const FACE: Face = { eye: 1.04, gap: 0.3, size: 0.088 };
const ring = (x: number, y: number, z: number, R: number, r: number): number =>
  Math.hypot(Math.hypot(x, z) - R, y) - r;
const starShape = (x: number, y: number, z: number): number => {
  let d = egg(x, y, z, 0, 0, 0, 0.5, 0.3, 0.5);
  for (let i = 0; i < 5; i++) {
    const a = Math.PI * (0.5 + 0.4 * i),
      c = Math.cos(a),
      t = Math.sin(a),
      q = clamp((x * c + z * t) / 0.7, 0, 1);
    d = join(d, (Math.hypot(x - c * 0.7 * q, y, z - t * 0.7 * q) - mix(0.3, 0.15, q)) * 0.9, 0.12);
  }
  return d;
};
/** Where something held in both wings sits. */
const HELD: Vec3 = [0, -0.95, 0.42];

export const FORMS: Record<PalForm, FormSpec> = {
  arch: { ...FACE, field: chick(DOWN, WAVE), props: [] },
  phones: {
    ...FACE,
    field: chick(DOWN, WAVE),
    props: [
      {
        tint: "prop",
        at: [0, -0.02, 1],
        size: 1,
        field(x, y, z) {
          const a = Math.atan2(z, x);
          let d = a > -0.2 || a < -2.94 ? ring(x * 0.92, y, z * 1.06, 0.7, 0.075) * 0.95 : 9;
          for (const s of [-1, 1])
            d = join(d, egg(x, y, z, s * 0.84, -0.06, -0.04, 0.19, 0.33, 0.36), 0.05);
          return d;
        },
      },
      {
        tint: "pale",
        at: [0, -0.02, 1],
        size: 1,
        field: (x, y, z) =>
          Math.min(
            egg(x, y, z, -1, -0.07, -0.04, 0.07, 0.18, 0.2),
            egg(x, y, z, 1, -0.07, -0.04, 0.07, 0.18, 0.2),
          ),
      },
    ],
  },
  coffee: {
    ...FACE,
    field: chick(HUG, HUG),
    props: [
      {
        tint: "pale",
        at: HELD,
        size: 0.29,
        field: (x, y, z) => drum(x, y, z, 0.62 + z * 0.12, -0.9, 0.62, 0.12),
      },
      {
        tint: "prop",
        at: HELD,
        size: 0.29,
        field: (x, y, z) =>
          Math.min(
            join(
              drum(x, y, z, 0.8, 0.56, 0.78, 0.09),
              meet(egg(x, y, z, 0, 0, 0.74, 0.66, 0.66, 0.42), 0.7 - z, 0.05),
              0.05,
            ),
            drum(x, y, z, 0.68 + z * 0.12, -0.42, 0.2, 0.05),
          ),
      },
      {
        tint: "prop",
        at: [0.04, -0.95, 0.78],
        size: 0.29,
        field: (x, y, z) => rod(x, y, z, -0.04, 0, -0.4, 0.1, 0, 0.34, 0.1),
      },
    ],
  },
  clock: {
    ...FACE,
    field: chick(HUG, HUG),
    props: [
      {
        tint: "prop",
        at: HELD,
        size: 0.31,
        field(x, y, z) {
          let d = Math.max(Math.hypot(x, z) - 0.72, Math.abs(y) - 0.18) - 0.12;
          for (const s of [-1, 1]) {
            d = join(d, egg(x, y, z, s * 0.52, 0, 0.84, 0.32, 0.27, 0.27), 0.04);
            d = join(d, rod(x, y, z, s * 0.4, 0, -0.7, s * 0.56, 0, -0.96, 0.1), 0.05);
          }
          return d;
        },
      },
      {
        tint: "#FFFDF6",
        at: HELD,
        size: 0.31,
        field: (x, y, z) => Math.max(Math.hypot(x, z) - 0.6, Math.abs(y + 0.28) - 0.03) - 0.04,
      },
      {
        tint: "#2A2430",
        at: HELD,
        size: 0.31,
        field: (x, y, z) =>
          Math.min(
            rod(x, y, z, 0, -0.38, 0, 0, -0.38, 0.38, 0.055),
            rod(x, y, z, 0, -0.38, 0, 0.26, -0.38, 0.12, 0.055),
          ),
      },
    ],
  },
  flame: {
    ...FACE,
    field: chick(CHEER, HUG),
    props: [
      {
        // The headband students tie on when they mean it.
        tint: "prop",
        at: [0, -0.03, 1.31],
        size: 1,
        field(x, y, z) {
          const r = Math.hypot(x / 0.66, y / 0.6),
            tilt = z - y * 0.1;
          let d = Math.max(Math.abs(r - 0.94) * 0.62 - 0.03, Math.abs(tilt) - 0.075) - 0.025;
          d = join(d, egg(x, y, z, 0.6, -0.14, 0, 0.1, 0.1, 0.1), 0.04);
          d = join(d, rod(x, y, z, 0.62, -0.14, 0, 0.9, -0.12, 0.13, 0.06), 0.05);
          return join(d, rod(x, y, z, 0.62, -0.14, 0, 0.86, -0.14, -0.17, 0.06), 0.05);
        },
      },
    ],
  },
  toast: {
    ...FACE,
    field: chick(HUG, HUG),
    props: [
      {
        tint: "#C97B3A",
        at: HELD,
        size: 0.34,
        field(x, y, z) {
          let d = slab(x, y, z, 0, 0, -0.12, 0.66, 0.17, 0.6, 0.15);
          for (const s of [-1, 1])
            d = join(d, egg(x, y, z, s * 0.34, 0, 0.44, 0.45, 0.19, 0.32), 0.08);
          return d;
        },
      },
      {
        tint: "#FFE2A6",
        at: HELD,
        size: 0.34,
        field(x, y, z) {
          let d = slab(x, y, z, 0, -0.12, -0.12, 0.54, 0.1, 0.48, 0.09);
          for (const s of [-1, 1])
            d = join(d, egg(x, y, z, s * 0.3, -0.1, 0.4, 0.36, 0.13, 0.25), 0.08);
          return d;
        },
      },
    ],
  },
  cloud: {
    ...FACE,
    field: chick(DOWN, DOWN, false),
    props: [
      {
        // A floppy nightcap, all one colour so it is not a Santa hat.
        tint: "prop",
        at: [0, 0, 1.3],
        size: 1,
        field(x, y, z) {
          const brim = Math.hypot((Math.hypot(x / 0.67, y / 0.61) - 1) * 0.6, z) - 0.1;
          let d = meet(egg(x, y, z, 0, 0, 0, 0.62, 0.56, 0.46), -z, 0.05);
          d = join(d, rod(x, y, z, 0.12, 0, 0.34, 0.5, -0.1, 0.42, 0.17), 0.18);
          d = join(d, rod(x, y, z, 0.5, -0.1, 0.42, 0.8, -0.22, 0.1, 0.1), 0.12);
          return join(d, brim, 0.04);
        },
      },
      {
        tint: "pale",
        at: [0.84, -0.25, 1.3],
        size: 1,
        field: (x, y, z) => egg(x, y, z, 0, 0, 0, 0.15, 0.15, 0.15),
      },
    ],
  },
  star: {
    ...FACE,
    field: chick(CHEER, CHEER, false),
    props: [{ tint: "prop", at: [0, -0.16, 1.76], size: 0.34, field: starShape }],
  },
};

/** What the pal melts into between two forms. */
export const PUDDLE: Field = (x, y, z) => stand(egg(x, y, z, 0, 0, 0.26, 0.98, 0.78, 0.36), z);
