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

/** The belly every form shares: a full drop sitting low, wider than it is tall. */
const belly = (x: number, y: number, z: number, w = 1, h = 1): number =>
  egg(x, y, z, 0, 0, 0.6 * h, 0.98 * w, 0.76 * w, 0.62 * h);
const FACE: Face = { eye: 0.62, gap: 0.215, size: 0.1 };

/** Everything is blown up like a balloon: fat lobes, tight soft creases, nothing thin. */
export const FORMS: Record<PalForm, FormSpec> = {
  arch: {
    ...FACE,
    field(x, y, z) {
      let d = belly(x, y, z);
      d = join(d, rod(x, y, z, -0.27, 0, 0.92, -0.02, 0, 1.4, 0.36), 0.1);
      return stand(join(d, rod(x, y, z, 0.38, 0.02, 0.86, 0.62, 0.02, 1.13, 0.33), 0.05), z);
    },
  },
  coffee: {
    ...FACE,
    eye: 0.56,
    field(x, y, z) {
      let d = drum(x, y, z, 0.7 + z * 0.1, 0, 1.06, 0.36);
      d = join(d, egg(x, y, z, 0, 0, 1.08, 0.83, 0.76, 0.15), 0.07);
      d = join(d, egg(x, y, z, 0, 0, 1.2, 0.7, 0.64, 0.36), 0.06);
      return stand(join(d, rod(x, y, z, 0.12, 0, 1.4, 0.34, 0, 1.72, 0.15), 0.06), z);
    },
  },
  phones: {
    ...FACE,
    field(x, y, z) {
      let d = belly(x, y, z, 0.8, 1.08);
      for (const s of [-1, 1]) d = join(d, egg(x, y, z, s * 0.82, 0, 0.68, 0.27, 0.36, 0.38), 0.05);
      const a = Math.atan2(z - 0.74, x),
        over = Math.hypot(Math.hypot(x, (z - 0.74) * 0.86) - 0.84, y) - 0.14;
      return stand(join(d, a > -0.1 || a < -3.04 ? over : 9, 0.05), z);
    },
  },
  clock: {
    ...FACE,
    eye: 0.66,
    field(x, y, z) {
      let d = egg(x, y, z, 0, 0, 0.68, 0.84, 0.64, 0.64);
      for (const s of [-1, 1]) {
        d = join(d, egg(x, y, z, s * 0.52, 0, 1.32, 0.37, 0.32, 0.33), 0.05);
        d = join(d, egg(x, y, z, s * 0.46, -0.06, 0.15, 0.25, 0.28, 0.18), 0.06);
      }
      return stand(join(d, egg(x, y, z, 0, 0, 1.4, 0.15, 0.15, 0.2), 0.05), z);
    },
  },
  toast: {
    ...FACE,
    eye: 0.58,
    field(x, y, z) {
      let d = slab(x, y, z, 0, 0, 0.52, 0.8, 0.46, 0.54, 0.4);
      for (const s of [-1, 1]) d = join(d, egg(x, y, z, s * 0.42, 0, 1.04, 0.54, 0.46, 0.38), 0.06);
      return stand(d, z);
    },
  },
  cloud: {
    ...FACE,
    eye: 0.5,
    field(x, y, z) {
      let d = egg(x, y, z, 0, 0, 0.46, 0.82, 0.64, 0.46);
      for (const [cx, cz, r] of [
        [-0.68, 0.44, 0.44],
        [0.7, 0.42, 0.42],
        [-0.28, 0.94, 0.5],
        [0.4, 0.84, 0.42],
      ])
        d = join(d, egg(x, y, z, cx, 0.03, cz, r, r, r), 0.06);
      return stand(d, z);
    },
  },
  star: {
    ...FACE,
    eye: 0.76,
    field(x, y, z) {
      let d = egg(x, y, z, 0, 0, 0.78, 0.6, 0.54, 0.58);
      for (let i = 0; i < 5; i++) {
        const a = Math.PI * (0.5 + 0.4 * i),
          c = Math.cos(a),
          t = Math.sin(a),
          q = clamp((x * c + (z - 0.78) * t) / 0.68, 0, 1);
        d = join(
          d,
          Math.hypot(x - c * 0.68 * q, y * 0.95, z - 0.78 - t * 0.68 * q) - mix(0.36, 0.28, q),
          0.08,
        );
      }
      return stand(d, z);
    },
  },
  flame: {
    ...FACE,
    field(x, y, z) {
      const q = clamp((z - 0.75) / 0.92, 0, 1),
        bend = 0.42 * q * q - 0.44 * q;
      let d = belly(x, y, z, 0.92, 1.02);
      d = join(
        d,
        (Math.hypot(x - bend, y, z - 0.75 - 0.92 * q) - mix(0.6, 0.17, q ** 1.15)) * 0.75,
        0.14,
      );
      return stand(join(d, rod(x, y, z, 0.46, 0, 0.72, 0.68, 0, 1.12, 0.25), 0.06), z);
    },
  },
};

/** What the pal melts into between two forms. */
export const PUDDLE: Field = (x, y, z) => stand(egg(x, y, z, 0, 0, 0.24, 1, 0.78, 0.36), z);
