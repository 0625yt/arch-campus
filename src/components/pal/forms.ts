import type { PalForm } from "@/lib/pal";

/**
 * The shapes the pal can take. Each is a signed distance field (negative inside), z up, standing
 * on z = 0 and looking toward -y, so two shapes can be blended into each other.
 */

/** Height of the eyes, half the space between them, and how big they are. */
export interface Face {
  eye: number;
  gap: number;
  size: number;
}
export type Field = (x: number, y: number, z: number) => number;
export interface FormSpec extends Face {
  field: Field;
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

/**
 * The body every form shares: a mochi settling under its own weight, widest low down. The forms
 * only grow something out of it, so it stays the same friend doing an impression.
 */
const mochi = (x: number, y: number, z: number, w = 1, h = 1): number =>
  join(
    egg(x, y, z, 0, 0, 0.42, 0.86 * w, 0.7 * w, 0.5),
    egg(x, y, z, 0, 0, 0.74 * h, 0.64 * w, 0.56 * w, 0.52 * h),
    0.3,
  );
const FACE: Face = { eye: 0.56, gap: 0.31, size: 0.094 };

export const FORMS: Record<PalForm, FormSpec> = {
  arch: {
    ...FACE,
    eye: 0.62,
    field(x, y, z) {
      // Leans a little and holds two stubby arms up, as if it wants to be picked up.
      const lean = 0.03 * z * z;
      let d = mochi(x - lean, y, z, 1, 1.13);
      for (const s of [-1, 1])
        d = join(d, rod(x, y, z, s * 0.66, -0.1, 0.5, s * 0.92, -0.16, 0.66, 0.14), 0.1);
      return stand(d, z);
    },
  },
  coffee: {
    ...FACE,
    eye: 0.54,
    field(x, y, z) {
      let d = drum(x, y, z, 0.62 + z * 0.09, 0, 1, 0.3);
      d = join(d, drum(x, y, z, 0.8, 0.9, 1.12, 0.11), 0.05);
      d = join(d, egg(x, y, z, 0, 0, 1.12, 0.6, 0.56, 0.3), 0.06);
      return stand(join(d, rod(x, y, z, 0.12, 0, 1.3, 0.26, 0, 1.74, 0.105), 0.06), z);
    },
  },
  phones: {
    ...FACE,
    field(x, y, z) {
      let d = mochi(x, y, z, 0.92, 0.98);
      for (const s of [-1, 1]) d = join(d, egg(x, y, z, s * 0.85, 0, 0.68, 0.22, 0.34, 0.34), 0.04);
      const a = Math.atan2(z - 0.72, x),
        over = Math.hypot(Math.hypot(x, z - 0.72) - 0.84, y) - 0.12;
      return stand(join(d, a > -0.1 || a < -3.04 ? over : 9, 0.05), z);
    },
  },
  clock: {
    ...FACE,
    eye: 0.6,
    field(x, y, z) {
      let d = egg(x, y, z, 0, 0, 0.66, 0.78, 0.6, 0.64);
      for (const s of [-1, 1]) {
        const u = (x - s * 0.5) * 0.8 - (z - 1.27) * s * 0.6,
          v = (z - 1.27) * 0.8 + (x - s * 0.5) * s * 0.6;
        d = join(d, meet(egg(u, y, v, 0, 0, -0.08, 0.34, 0.3, 0.32), -0.07 - v, 0.1), 0.03);
        d = join(d, egg(x, y, z, s * 0.42, -0.08, 0.13, 0.2, 0.24, 0.15), 0.06);
      }
      return stand(join(d, egg(x, y, z, 0, 0, 1.36, 0.11, 0.11, 0.15), 0.06), z);
    },
  },
  toast: {
    ...FACE,
    field(x, y, z) {
      let d = slab(x, y, z, 0, 0, 0.5, 0.74, 0.44, 0.5, 0.34);
      for (const s of [-1, 1]) d = join(d, egg(x, y, z, s * 0.38, 0, 1, 0.5, 0.43, 0.32), 0.09);
      return stand(d, z);
    },
  },
  cloud: {
    ...FACE,
    eye: 0.5,
    field(x, y, z) {
      let d = egg(x, y, z, 0, 0, 0.44, 0.8, 0.6, 0.44);
      for (const [cx, cz, r] of [
        [-0.64, 0.42, 0.42],
        [0.68, 0.4, 0.4],
        [-0.26, 0.86, 0.46],
        [0.36, 0.8, 0.4],
      ])
        d = join(d, egg(x, y, z, cx, 0.03, cz, r, r, r), 0.12);
      return stand(d, z);
    },
  },
  star: {
    ...FACE,
    eye: 0.74,
    gap: 0.29,
    field(x, y, z) {
      let d = egg(x, y, z, 0, 0, 0.74, 0.6, 0.5, 0.56);
      for (let i = 0; i < 5; i++) {
        const a = Math.PI * (0.5 + 0.4 * i),
          c = Math.cos(a),
          t = Math.sin(a),
          q = clamp((x * c + (z - 0.76) * t) / 0.66, 0, 1);
        d = join(
          d,
          (Math.hypot(x - c * 0.66 * q, y * 0.95, z - 0.76 - t * 0.66 * q) - mix(0.42, 0.21, q)) *
            0.9,
          0.14,
        );
      }
      return stand(d, z);
    },
  },
  flame: {
    ...FACE,
    field(x, y, z) {
      const q = clamp((z - 0.8) / 0.86, 0, 1),
        bend = 0.3 * q * q - 0.34 * q;
      let d = mochi(x, y, z, 1, 0.95);
      // A second, smaller lick, so it reads as a flame and not a drop.
      const p = clamp((z - 0.72) / 0.5, 0, 1);
      d = join(
        d,
        (Math.hypot(x - 0.44 - 0.16 * p, y, z - 0.72 - 0.5 * p) - mix(0.26, 0.09, p)) * 0.85,
        0.12,
      );
      return stand(
        join(
          d,
          (Math.hypot(x - bend, y, z - 0.8 - 0.86 * q) - mix(0.46, 0.1, q ** 0.8)) * 0.75,
          0.2,
        ),
        z,
      );
    },
  },
};

/** What the pal melts into between two forms. */
export const PUDDLE: Field = (x, y, z) => stand(egg(x, y, z, 0, 0, 0.2, 0.98, 0.74, 0.3), z);
