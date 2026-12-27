import type { PalFace } from "@/lib/pal";
import { clamp, type Face, type Field, fieldOf, mix, POSES, PUDDLE, PUDDLE_FACE } from "./forms";
import { unit, type Vec3 } from "./vec";

const G = { x0: -1.35, y0: -0.96, z0: -0.12, s: 0.036, nx: 76, ny: 54, nz: 62 };
const SIZE = G.nx * G.ny * G.nz,
  row = G.nx,
  floor2 = G.nx * G.ny;
export type Shape = PalFace | "puddle";
/** One pose's grid, filled layer by layer up to `next`. */
interface Grid {
  f: Float32Array;
  field: Field;
  next: number;
}
const grids: Partial<Record<Shape, Grid>> = {};
/** Works on a pose's grid for about `ms`. True once it is complete. */
export function prepareGrid(name: Shape, ms: number): boolean {
  grids[name] ??= {
    f: new Float32Array(SIZE),
    field: name === "puddle" ? PUDDLE : fieldOf(POSES[name]),
    next: 0,
  };
  const grid = grids[name],
    { f, field } = grid,
    end = performance.now() + ms;
  while (grid.next < G.nz) {
    const k = grid.next++;
    let o = k * floor2;
    for (let j = 0; j < G.ny; j++)
      for (let i = 0; i < G.nx; i++) f[o++] = field(G.x0 + i * G.s, G.y0 + j * G.s, G.z0 + k * G.s);
    if (performance.now() >= end) break;
  }
  return grid.next === G.nz;
}
/** Sampled once per pose and kept: about 1 MB each. Finishes whatever prepareGrid() left. */
export function gridOf(name: Shape): Float32Array {
  prepareGrid(name, Number.POSITIVE_INFINITY);
  return (grids[name] as Grid).f;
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

const MAX_POINTS = 24000;
/** The pal's skin: a mesh rebuilt from the grid whenever the shape changes. */
export class Body {
  readonly f = new Float32Array(SIZE);
  private readonly old = new Float32Array(SIZE);
  private oldFace: Face = PUDDLE_FACE;
  private readonly cell = new Int32Array(SIZE);
  readonly p = new Float32Array(3 * MAX_POINTS);
  readonly n = new Float32Array(3 * MAX_POINTS);
  /** How open the space in front of each point is, 0 in a crease to 1. */
  readonly open = new Float32Array(MAX_POINTS);
  readonly tris = new Uint16Array(150000);
  face: Face = PUDDLE_FACE;
  count = 0;
  edge = 0;
  version = 0;

  constructor(shape: Shape) {
    this.set(shape);
  }
  set(shape: Shape) {
    this.f.set(gridOf(shape));
    this.face = shape === "puddle" ? PUDDLE_FACE : POSES[shape];
    this.build();
  }
  /** Remembers how it looks right now, as the start of the next flow(). */
  hold() {
    this.old.set(this.f);
    this.oldFace = this.face;
  }
  /** From what hold() kept to `shape`, k from 0 to 1. */
  flow(shape: Shape, k: number) {
    const to = gridOf(shape),
      face = shape === "puddle" ? PUDDLE_FACE : POSES[shape],
      { f, old, oldFace } = this;
    for (let i = 0; i < SIZE; i++) f[i] = old[i] + (to[i] - old[i]) * k;
    this.face = {
      eye: mix(oldFace.eye, face.eye, k),
      gap: mix(oldFace.gap, face.gap, k),
      size: mix(oldFace.size, face.size, k),
      tall: mix(oldFace.tall, face.tall, k),
    };
    this.build();
  }
  private build() {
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
      const away = Math.max(Math.abs(x) - 1.32, Math.abs(y) - 0.92, z - 2.05, -0.1 - z);
      const v = away > 0 ? away + 0.02 : look(this.f, x, y, z);
      if (v < 0.004) return [x, y, z];
      t += Math.max(0.006, v * 0.7);
    }
    return null;
  }
}
