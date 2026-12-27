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
const doorway = (x: number, z: number, d: number, w: number, h: number): number => {
  const top = Math.hypot(x, z - (h - w)) - w,
    low = Math.max(Math.abs(x) - w, Math.abs(z - (h - w) / 2) - (h - w) / 2);
  return meet(d, -Math.min(top, low), 0.13);
};
const stand = (d: number, z: number): number => meet(d, -z, 0.1);

export const FORMS: Record<PalForm, FormSpec> = {
  arch: {
    eye: 0.78,
    gap: 0.33,
    size: 0.092,
    field(x: number, y: number, z: number) {
      let d = egg(x, y, z, 0, 0, 0.86, 0.82, 0.64, 0.78);
      for (const s of [-1, 1])
        d = join(d, egg(x, y, z, s * 0.47, -0.02, 0.3, 0.38, 0.44, 0.34), 0.25);
      return stand(doorway(x, z, d, 0.17, 0.33), z);
    },
  },
  coffee: {
    eye: 0.62,
    gap: 0.25,
    size: 0.085,
    field(x: number, y: number, z: number) {
      const r = 0.47 + z * 0.13;
      let d = drum(x, y, z, r, 0, 1.12, 0.16);
      d = join(d, drum(x, y, z, 0.7, 1.05, 1.2, 0.07), 0.035);
      d = join(d, meet(egg(x, y, z, 0, 0, 1.16, 0.58, 0.58, 0.34), 1.14 - z, 0.04), 0.05);
      return stand(join(d, rod(x, y, z, 0.06, 0, 1.4, 0.24, 0, 1.92, 0.062), 0.04), z);
    },
  },
  phones: {
    eye: 0.72,
    gap: 0.32,
    size: 0.092,
    field(x: number, y: number, z: number) {
      let d = egg(x, y, z, 0, 0, 0.74, 0.72, 0.62, 0.74);
      for (const s of [-1, 1])
        d = join(d, egg(x, y, z, s * 0.84, 0, 0.78, 0.17, 0.31, 0.35), 0.035);
      const a = Math.atan2(z - 0.78, x),
        over = Math.hypot(Math.hypot(x / 0.9, (z - 0.78) / 0.94) * 0.92 - 0.92, y) - 0.075;
      return stand(join(d, a > -0.1 || a < -3.04 ? over : 9, 0.05), z);
    },
  },
  clock: {
    eye: 0.78,
    gap: 0.29,
    size: 0.09,
    field(x: number, y: number, z: number) {
      let d = egg(x, y, z, 0, 0, 0.8, 0.74, 0.5, 0.7);
      for (const s of [-1, 1]) {
        const c = 0.77,
          t = s * 0.64,
          u = (x - s * 0.52) * c - (z - 1.42) * t,
          v = (z - 1.42) * c + (x - s * 0.52) * t;
        d = join(d, meet(egg(u, y, v, 0, 0, -0.06, 0.31, 0.29, 0.3), -0.05 - v, 0.07), 0.03);
        d = join(d, rod(x, y, z, s * 0.36, 0, 0.3, s * 0.52, 0, 0.1, 0.11), 0.08);
      }
      return stand(join(d, rod(x, y, z, 0, 0, 1.45, 0, 0, 1.68, 0.075), 0.06), z);
    },
  },
  toast: {
    eye: 0.68,
    gap: 0.3,
    size: 0.092,
    field(x: number, y: number, z: number) {
      let d = slab(x, y, z, 0, 0, 0.56, 0.68, 0.34, 0.58, 0.22);
      for (const s of [-1, 1]) d = join(d, egg(x, y, z, s * 0.36, 0, 1.12, 0.46, 0.34, 0.33), 0.1);
      return stand(d, z);
    },
  },
  cloud: {
    eye: 0.54,
    gap: 0.3,
    size: 0.09,
    field(x: number, y: number, z: number) {
      let d = egg(x, y, z, 0, 0, 0.42, 1, 0.52, 0.42);
      d = join(d, egg(x, y, z, -0.12, 0, 0.92, 0.5, 0.46, 0.48), 0.1);
      d = join(d, egg(x, y, z, 0.5, 0, 0.72, 0.38, 0.4, 0.38), 0.09);
      return stand(join(d, egg(x, y, z, -0.64, 0, 0.58, 0.36, 0.38, 0.34), 0.09), z);
    },
  },
  star: {
    eye: 0.7,
    gap: 0.25,
    size: 0.088,
    field(x: number, y: number, z: number) {
      let d = egg(x, y, z, 0, 0, 0.7, 0.5, 0.4, 0.5);
      for (let i = 0; i < 5; i++) {
        const a = Math.PI * (0.5 + 0.4 * i),
          c = Math.cos(a),
          t = Math.sin(a),
          q = clamp((x * c + (z - 0.7) * t) / 0.72, 0, 1);
        d = join(
          d,
          (Math.hypot(x - c * 0.72 * q, y * 0.95, z - 0.7 - t * 0.72 * q) - mix(0.36, 0.125, q)) *
            0.9,
          0.13,
        );
      }
      return stand(d, z);
    },
  },
  flame: {
    eye: 0.58,
    gap: 0.29,
    size: 0.09,
    field(x: number, y: number, z: number) {
      const bend = 0.2 * clamp((z - 0.7) / 1.1, 0, 1) ** 2,
        q = clamp((z - 0.62) / 1.15, 0, 1);
      let d = egg(x, y, z, 0, 0, 0.6, 0.7, 0.58, 0.6);
      d = join(
        d,
        (Math.hypot(x + 0.06 - bend, y, z - 0.62 - 1.15 * q) - mix(0.5, 0.1, q ** 0.8)) * 0.8,
        0.14,
      );
      const p = clamp((z - 0.7) / 0.55, 0, 1);
      return stand(
        join(
          d,
          (Math.hypot(x - 0.45 - 0.13 * p, y, z - 0.7 - 0.55 * p) - mix(0.22, 0.09, p)) * 0.9,
          0.12,
        ),
        z,
      );
    },
  },
};

/** What the pal melts into between two forms. */
export const PUDDLE: Field = (x, y, z) => stand(egg(x, y, z, 0, 0, 0.2, 0.98, 0.74, 0.3), z);
