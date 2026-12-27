import type { PalForm } from "@/lib/pal";
import { clamp, type Face, type Field, FORMS, mix, PUDDLE } from "./forms";
import { unit, type Vec3 } from "./vec";

const G = { x0: -1.24, y0: -1.1, z0: -0.12, s: 0.036, nx: 70, ny: 56, nz: 62 };
const SIZE = G.nx * G.ny * G.nz,
  row = G.nx,
  floor2 = G.nx * G.ny;
const sample = (field: Field): Float32Array => {
  const f = new Float32Array(SIZE);
  let o = 0;
  for (let k = 0; k < G.nz; k++)
    for (let j = 0; j < G.ny; j++)
      for (let i = 0; i < G.nx; i++) f[o++] = field(G.x0 + i * G.s, G.y0 + j * G.s, G.z0 + k * G.s);
  return f;
};
type GridName = PalForm | "puddle";
const grids: Partial<Record<GridName, Float32Array>> = {};
/** Sampled once per form and kept: about 970 KB each. */
export function gridOf(name: GridName): Float32Array {
  grids[name] ??= sample(name === "puddle" ? PUDDLE : FORMS[name].field);
  return grids[name];
}

/** The value and slope of a grid anywhere, by straight blending between its points. */
function look(f: Float32Array, x: number, y: number, z: number): number {
  x = clamp((x - G.x0) / G.s, 0, G.nx - 1.001);
  y = clamp((y - G.y0) / G.s, 0, G.ny - 1.001);
  z = clamp((z - G.z0) / G.s, 0, G.nz - 1.001);
  const i = x | 0,
    j = y | 0,
    k = z | 0,
    o = i + row * j + floor2 * k;
  x -= i;
  y -= j;
  z -= k;
  const a = mix(f[o], f[o + 1], x),
    b = mix(f[o + row], f[o + row + 1], x),
    c = mix(f[o + floor2], f[o + floor2 + 1], x),
    d = mix(f[o + floor2 + row], f[o + floor2 + row + 1], x);
  const v = mix(mix(a, b, y), mix(c, d, y), z);
  return v;
}

const PUDDLE_FACE: Face = { eye: 0.4, gap: 0.33, size: 0.085 };
const MAX_POINTS = 24000;
/** A surface rebuilt from a sampled field. */
class Skin {
  readonly f = new Float32Array(SIZE);
  private readonly cell = new Int32Array(SIZE);
  readonly p = new Float32Array(3 * MAX_POINTS);
  readonly n = new Float32Array(3 * MAX_POINTS);
  /** How open the space in front of each point is, 0 in a crease to 1. */
  readonly open = new Float32Array(MAX_POINTS);
  readonly tris = new Uint16Array(150000);
  count = 0;
  edge = 0;
  version = 0;

  build() {
    const { f, cell, p, n, open, tris } = this,
      { nx, ny, nz, s } = G;
    let v = 0,
      t = 0;
    for (let k = 0; k < nz - 1; k++)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const o = i + row * j + floor2 * k,
            q = [
              f[o],
              f[o + 1],
              f[o + row],
              f[o + row + 1],
              f[o + floor2],
              f[o + floor2 + 1],
              f[o + floor2 + row],
              f[o + floor2 + row + 1],
            ];
          let under = 0;
          for (let c = 0; c < 8; c++) if (q[c] < 0) under++;
          if (!under || under === 8) continue;
          let x = 0,
            y = 0,
            z = 0,
            m = 0;
          for (let a = 0; a < 8; a++)
            for (let bit = 1; bit < 8; bit <<= 1) {
              const b = a | bit;
              if (a === b || q[a] < 0 === q[b] < 0) continue;
              const h = q[a] / (q[a] - q[b]);
              x += (a & 1) + (bit === 1 ? h : 0);
              y += ((a >> 1) & 1) + (bit === 2 ? h : 0);
              z += (a >> 2) + (bit === 4 ? h : 0);
              m++;
            }
          cell[o] = v;
          const r = v * 3;
          p[r] = G.x0 + (i + x / m) * s;
          p[r + 1] = G.y0 + (j + y / m) * s;
          p[r + 2] = G.z0 + (k + z / m) * s;
          v++;
        }
    const e = s * 1.3; // Wide enough to glide over the grid.
    for (let i = 0; i < v; i++) {
      const r = i * 3;
      let gx = 0,
        gy = 0,
        gz = 0,
        l = 1;
      for (let turn = 0; turn < 2; turn++) {
        // Slide each point onto the true surface.
        const x = p[r],
          y = p[r + 1],
          z = p[r + 2];
        gx = look(f, x + e, y, z) - look(f, x - e, y, z);
        gy = look(f, x, y + e, z) - look(f, x, y - e, z);
        gz = look(f, x, y, z + e) - look(f, x, y, z - e);
        l = Math.hypot(gx, gy, gz) || 1;
        const d = clamp(look(f, x, y, z) / (l / (2 * e)), -0.02, 0.02) * (turn ? 0 : 0.8);
        p[r] -= (gx / l) * d;
        p[r + 1] -= (gy / l) * d;
        p[r + 2] -= (gz / l) * d;
      }
      n[r] = gx / l;
      n[r + 1] = gy / l;
      n[r + 2] = gz / l;
      open[i] = clamp(
        look(f, p[r] + n[r] * 0.16, p[r + 1] + n[r + 1] * 0.16, p[r + 2] + n[r + 2] * 0.16) / 0.15,
        0,
        1,
      );
    }
    for (let k = 1; k < nz - 1; k++)
      for (let j = 1; j < ny - 1; j++)
        for (let i = 1; i < nx - 1; i++) {
          const o = i + row * j + floor2 * k,
            inside = f[o] < 0;
          for (let d = 0; d < 3; d++) {
            const step = d === 0 ? 1 : d === 1 ? row : floor2;
            if (inside === f[o + step] < 0) continue;
            const U = d === 0 ? row : d === 1 ? floor2 : 1,
              V = d === 0 ? floor2 : d === 1 ? 1 : row;
            const a = cell[o - U - V],
              b = cell[o - V],
              c = cell[o],
              e2 = cell[o - U];
            if (inside) {
              tris[t++] = a;
              tris[t++] = b;
              tris[t++] = c;
              tris[t++] = a;
              tris[t++] = c;
              tris[t++] = e2;
            } else {
              tris[t++] = a;
              tris[t++] = c;
              tris[t++] = b;
              tris[t++] = a;
              tris[t++] = e2;
              tris[t++] = c;
            }
          }
        }
    this.count = v;
    this.edge = t;
    this.version++;
  }
}

/** A finished mesh of one field, for things that never change shape. */
export function solidOf(field: Field) {
  // The grid stands on the floor; a thing on its own is modelled around its middle.
  const dy = G.y0 + (G.ny * G.s) / 2,
    dz = G.z0 + (G.nz * G.s) / 2;
  const skin = new Skin();
  skin.f.set(sample((x, y, z) => field(x, y - dy, z - dz)));
  skin.build();
  const { p, n, tris, count, edge } = skin;
  for (let i = 0; i < count * 3; i += 3) {
    p[i + 1] -= dy;
    p[i + 2] -= dz;
  }
  return {
    points: p.slice(0, count * 3),
    normals: n.slice(0, count * 3),
    tris: tris.slice(0, edge),
  };
}

/** The pal's own body, which blends from one pose to the next. */
export class Body extends Skin {
  face: Face = { eye: 0, gap: 0, size: 0 };

  constructor(form: PalForm) {
    super();
    this.set(form);
  }
  set(form: PalForm) {
    const { eye, gap, size } = FORMS[form];
    this.f.set(gridOf(form));
    this.face = { eye, gap, size };
    this.build();
  }
  /** t runs 0 to 1: down into a puddle, then up as the next form. */
  blend(from: PalForm, to: PalForm, t: number) {
    const a = gridOf(from),
      b = gridOf(to),
      m = gridOf("puddle"),
      low = Math.sin(Math.PI * t) ** 0.8 * 0.88,
      s = t * t * (3 - 2 * t),
      wa = (1 - low) * (1 - s),
      wb = (1 - low) * s,
      { f } = this;
    for (let i = 0; i < SIZE; i++) f[i] = a[i] * wa + b[i] * wb + m[i] * low;
    for (const k of ["eye", "gap", "size"] as const)
      this.face[k] = mix(mix(FORMS[from][k], FORMS[to][k], s), PUDDLE_FACE[k], low);
    this.build();
  }
  /** Where the front of the body is at (x, z), and which way it faces. */
  front(x: number, z: number) {
    const { f } = this;
    let y = G.y0,
      d = 9;
    for (let i = 0; i < 90 && y < 0.5; i++) {
      d = look(f, x, y, z);
      if (d < 0.001) break;
      y += Math.max(0.004, d * 0.6);
    }
    const e = 0.09,
      g: Vec3 = [
        look(f, x + e, y, z) - look(f, x - e, y, z),
        look(f, x, y + e, z) - look(f, x, y - e, z),
        look(f, x, y, z + e) - look(f, x, y, z - e),
      ];
    return { at: [x, y, z] as Vec3, n: unit(g) };
  }
  /** Where a line of sight meets the skin, or null when it misses. */
  pick(o: Vec3, d: Vec3): Vec3 | null {
    let t = 5;
    for (let i = 0; i < 200 && t < 14; i++) {
      const x = o[0] + d[0] * t,
        y = o[1] + d[1] * t,
        z = o[2] + d[2] * t;
      const away = Math.max(Math.abs(x) - 1.22, Math.abs(y) - 1.05, z - 2.05, -0.1 - z);
      const v = away > 0 ? away + 0.02 : look(this.f, x, y, z);
      if (v < 0.004) return [x, y, z];
      t += Math.max(0.006, v * 0.7);
    }
    return null;
  }
}
