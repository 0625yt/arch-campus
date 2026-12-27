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

/** A limb that thins from radius r at a to q at b. */
const lobe = (
  x: number,
  y: number,
  z: number,
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    h = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(x - a[0] - dx * h, y, z - a[1] - dz * h) - mix(a[2], b[2], h);
};

/** The belly every form shares: a full drop sitting low, wider than it is tall. */
const belly = (x: number, y: number, z: number, w = 1, h = 1): number =>
  egg(x, y, z, 0, 0, 0.62 * h, 0.98 * w, 0.76 * w, 0.68 * h);
const FACE: Face = { eye: 0.76, gap: 0.194, size: 0.095 };

/** Everything is one soft lump: fat lobes that run into each other, nothing thin. */
export const FORMS: Record<PalForm, FormSpec> = {
  arch: {
    ...FACE,
    field(x, y, z) {
      // One big ear leaning over a small one. The big one grows out of the belly without a seam;
      // only the fold between the two is tight.
      let d = belly(x, y, z);
      const u = x + 0.2,
        w = z - 1.14, // The big ear is an egg tipped 27 degrees to the right.
        ear = egg(u * 0.891 - w * 0.454, y + 0.05, u * 0.454 + w * 0.891, 0, 0, 0, 0.5, 0.48, 0.75);
      d = join(d, ear, 0.16);
      return stand(join(d, lobe(x, y - 0.03, z, [0.42, 0.8, 0.38], [0.55, 1.17, 0.35]), 0.06), z);
    },
  },
  coffee: {
    ...FACE,
    eye: 0.68,
    field(x, y, z) {
      // A round mug under a heap of milk foam, with one fat handle.
      let d = join(
        egg(x, y, z, -0.1, 0, 0.6, 0.84, 0.76, 0.66),
        drum(x + 0.1, y, z, 0.78, 0.2, 1.16, 0.3),
        0.16,
      );
      d = join(d, Math.hypot(Math.hypot(x - 0.76, z - 0.66) - 0.31, y) - 0.135, 0.09);
      d = join(d, egg(x, y, z, -0.24, 0, 1.24, 0.46, 0.46, 0.36), 0.07);
      return stand(join(d, egg(x, y, z, 0.26, 0, 1.18, 0.34, 0.4, 0.28), 0.07), z);
    },
  },
  phones: {
    ...FACE,
    field(x, y, z) {
      // The band lies on the head, so nothing stands apart from the body.
      let d = egg(x, y, z, 0, 0, 0.72, 0.84, 0.74, 0.76);
      const arc = Math.hypot(Math.hypot(x, (z - 0.72) * 0.98) - 0.84, y) - 0.17;
      d = join(d, z > 0.5 ? arc : Math.max(arc, 0.5 - z), 0.07);
      for (const s of [-1, 1]) d = join(d, egg(x, y, z, s * 0.86, 0, 0.7, 0.27, 0.4, 0.4), 0.08);
      return stand(d, z);
    },
  },
  clock: {
    ...FACE,
    field(x, y, z) {
      let d = egg(x, y, z, 0, 0, 0.68, 0.9, 0.72, 0.7);
      for (const s of [-1, 1]) d = join(d, egg(x, y, z, s * 0.55, 0, 1.34, 0.38, 0.36, 0.34), 0.1);
      return stand(join(d, lobe(x, y, z, [0, 1.3, 0.16], [0, 1.5, 0.17]), 0.08), z);
    },
  },
  toast: {
    ...FACE,
    eye: 0.68,
    field(x, y, z) {
      let d = slab(x, y, z, 0, 0, 0.54, 0.82, 0.56, 0.56, 0.48);
      for (const s of [-1, 1]) d = join(d, egg(x, y, z, s * 0.4, 0, 1.08, 0.56, 0.54, 0.42), 0.12);
      return stand(d, z);
    },
  },
  cloud: {
    ...FACE,
    eye: 0.58,
    field(x, y, z) {
      let d = egg(x, y, z, 0, 0, 0.48, 0.9, 0.7, 0.5);
      for (const [cx, cz, r] of [
        [-0.72, 0.46, 0.44],
        [0.74, 0.42, 0.4],
        [-0.2, 0.98, 0.54],
        [0.46, 0.84, 0.4],
      ])
        d = join(d, Math.hypot(x - cx, y, z - cz) - r, 0.12);
      return stand(d, z);
    },
  },
  star: {
    ...FACE,
    eye: 0.82,
    field(x, y, z) {
      let d = egg(x, y, z, 0, 0, 0.78, 0.68, 0.6, 0.64);
      for (let i = 0; i < 5; i++) {
        const a = Math.PI * (0.5 + 0.4 * i),
          c = Math.cos(a),
          t = Math.sin(a),
          q = clamp((x * c + (z - 0.8) * t) / 0.68, 0, 1);
        d = join(
          d,
          Math.hypot(x - c * 0.68 * q, y * 0.95, z - 0.8 - t * 0.68 * q) - mix(0.42, 0.31, q),
          0.14,
        );
      }
      return stand(d, z);
    },
  },
  flame: {
    ...FACE,
    field(x, y, z) {
      const q = clamp((z - 0.75) / 0.92, 0, 1),
        bend = 0.36 * q * q - 0.42 * q;
      let d = belly(x, y, z, 0.96, 1.04);
      d = join(
        d,
        (Math.hypot(x - bend, y, z - 0.75 - 0.92 * q) - mix(0.62, 0.2, q ** 1.2)) * 0.75,
        0.18,
      );
      return stand(join(d, lobe(x, y, z, [0.44, 0.76, 0.3], [0.68, 1.18, 0.2]), 0.1), z);
    },
  },
};

/** What the pal melts into between two forms. */
export const PUDDLE: Field = (x, y, z) => stand(egg(x, y, z, 0, 0, 0.24, 1, 0.78, 0.36), z);
