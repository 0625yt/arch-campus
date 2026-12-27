import type { PalFace } from "@/lib/pal";
import type { Body } from "./body";
import { BODY, FLOOR, FLOOR_VERT, PART, VERT } from "./shaders";
import { cross, dot, mul, sub, unit, type Vec3 } from "./vec";

export interface PalLook {
  /** Upper and lower colour, "#rrggbb". */
  tone: readonly [string, string];
  face: PalFace;
  dark?: boolean;
  /** Stretch, then lean in x and y. */
  wob?: Vec3;
  /** Where a finger presses, and how deep. */
  poke?: [number, number, number, number];
  pokeDir?: Vec3;
  spin?: number;
  gaze?: [number, number];
}

type Uniforms = Record<string, WebGLUniformLocation | null>;
interface Program {
  p: WebGLProgram;
  at: Uniforms;
}
interface Mesh {
  vao: WebGLVertexArrayObject;
  b: WebGLBuffer[];
  e: WebGLBuffer;
  count: number;
}
interface Solid {
  points: Float32Array;
  normals: Float32Array;
  tris: Uint16Array;
}
interface Seat {
  o: Vec3;
  x: Vec3;
  y: Vec3;
  z: Vec3;
}
interface Camera {
  eye: Vec3;
  x: Vec3;
  y: Vec3;
  z: Vec3;
  f: number;
  fit: number;
  aspect: number;
  view: Float32Array;
}

const REST = {
  wob: [0, 0, 0] as Vec3,
  poke: [0, 0, 0, 0] as [number, number, number, number],
  pokeDir: [0, 1, 0] as Vec3,
  spin: 0,
  gaze: [0, 0] as [number, number],
  dark: false,
};
/** Where the pal is seen from when nobody turns it. The still pictures use the same view. */
export const VIEW = { yaw: -0.17, pitch: 0.13, far: 8.5 };

const hex = (h: string) =>
  [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2) as Vec3;
const frame = (x: Vec3, y: Vec3, z: Vec3, o: Vec3, s: Vec3) =>
  new Float32Array([
    ...x.map((v) => v * s[0]),
    0,
    ...y.map((v) => v * s[1]),
    0,
    ...z.map((v) => v * s[2]),
    0,
    ...o,
    1,
  ]);

/** Draws one pal on a canvas with WebGL2. Throws when the device has none. */
export class Stage {
  private readonly gl: WebGL2RenderingContext;
  private readonly body: Program;
  private readonly part: Program;
  private readonly ground: Program;
  private readonly map: WebGLTexture;
  private readonly none: WebGLVertexArrayObject;
  private readonly skin: Mesh;
  private readonly ball: Mesh;
  private readonly smile: Mesh;
  private readonly lid: Mesh;
  private seen = -1;
  private owner: Body | null = null;
  private cam: Camera | null = null;

  constructor(
    readonly canvas: HTMLCanvasElement,
    /** Keep the pixels after a frame, for saving a still picture. */
    keep = false,
  ) {
    const gl = canvas.getContext("webgl2", {
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: keep,
    });
    if (!gl) throw new Error("WebGL2 is not available");
    this.gl = gl;
    this.body = this.program(VERT, BODY);
    this.part = this.program(VERT, PART);
    this.ground = this.program(FLOOR_VERT, FLOOR);
    this.map = gl.createTexture();
    this.none = gl.createVertexArray();
    this.skin = this.buffers();
    this.ball = this.mesh(ballMesh());
    this.smile = this.mesh(bowMesh(1));
    this.lid = this.mesh(bowMesh(-1));
    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  /** Gives the graphics memory back at once; browsers allow only a few live contexts. */
  close() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
  private program(v: string, f: string): Program {
    const { gl } = this;
    const p = gl.createProgram();
    for (const [type, text] of [
      [gl.VERTEX_SHADER, v],
      [gl.FRAGMENT_SHADER, f],
    ] as const) {
      const s = gl.createShader(type);
      if (!s) throw new Error("WebGL context lost");
      gl.shaderSource(s, text);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
        throw new Error(gl.getShaderInfoLog(s) ?? "shader failed");
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    const at: Uniforms = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i)?.name;
      if (name) at[name] = gl.getUniformLocation(p, name);
    }
    return { p, at };
  }
  private buffers(): Mesh {
    const { gl } = this;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const b = [3, 3, 1].map((size, i) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, 0, 0);
      return buffer;
    });
    const e = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e);
    gl.bindVertexArray(null);
    return { vao, b, e, count: 0 };
  }
  private fill(m: Mesh, lists: Float32Array[], tris: Uint16Array, how: number): Mesh {
    const { gl } = this;
    gl.bindVertexArray(m.vao);
    lists.forEach((d, i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, m.b[i]);
      gl.bufferData(gl.ARRAY_BUFFER, d, how);
    });
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tris, how);
    m.count = tris.length;
    gl.bindVertexArray(null);
    return m;
  }
  private mesh({ points, normals, tris }: Solid): Mesh {
    const open = new Float32Array(points.length / 3).fill(1);
    return this.fill(this.buffers(), [points, normals, open], tris, this.gl.STATIC_DRAW);
  }
  private sync(b: Body) {
    if (this.seen === b.version && this.owner === b) return;
    this.seen = b.version;
    this.owner = b;
    const n = b.count * 3;
    const lists = [b.p.subarray(0, n), b.n.subarray(0, n), b.open.subarray(0, b.count)];
    this.fill(this.skin, lists, b.tris.subarray(0, b.edge), this.gl.DYNAMIC_DRAW);
    this.shadow(b);
  }
  /** What stands near the floor from above, blurred: red for contact, green for the whole. */
  private shadow({ p, count }: Body) {
    const N = 64,
      R = 2.6,
      near = new Float32Array(N * N),
      far = new Float32Array(N * N),
      t = new Float32Array(N * N),
      { gl } = this;
    for (let i = 0; i < count * 3; i += 3) {
      const o =
        Math.round(((p[i] / R) * 0.5 + 0.5) * (N - 1)) +
        Math.round(((p[i + 1] / R) * 0.5 + 0.5) * (N - 1)) * N;
      near[o] = Math.max(near[o], Math.exp(-p[i + 2] * 7));
      far[o] = Math.max(far[o], Math.exp(-p[i + 2] * 0.9));
    }
    const blur = (a: Float32Array, r: number) => {
      for (let k = 0; k < 2; k++)
        for (const [d, e] of [
          [1, N],
          [N, 1],
        ]) {
          for (let j = 0; j < N; j++)
            for (let i = 0; i < N; i++) {
              let s = 0;
              for (let q = -r; q <= r; q++) {
                const c = i + q;
                if (c >= 0 && c < N) s += a[j * e + c * d];
              }
              t[j * e + i * d] = s / (2 * r + 1);
            }
          a.set(t);
        }
    };
    blur(near, 1);
    blur(far, 4);
    const px = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) {
      px[i * 4] = near[i] * 255;
      px[i * 4 + 1] = far[i] * 255;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  private bind(program: Program) {
    // biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
    this.gl.useProgram(program.p);
  }
  camera(yaw: number, pitch: number, far: number, w: number, h: number) {
    const at: Vec3 = [0, 0, 0.86];
    const a = yaw - Math.PI / 2;
    const eye: Vec3 = [
      at[0] + Math.cos(a) * Math.cos(pitch) * far,
      at[1] + Math.sin(a) * Math.cos(pitch) * far,
      at[2] + Math.sin(pitch) * far,
    ];
    const z = unit(sub(eye, at));
    const x = unit(cross([0, 0, 1], z));
    const y = cross(z, x);
    const f = 1 / Math.tan(0.165);
    const aspect = w / h;
    const fit = Math.min(1, aspect);
    const n = 2;
    const e = 30;
    // biome-ignore format: matrices read best as four columns
    const proj = new Float32Array([(f * fit) / aspect, 0, 0, 0, 0, f * fit, 0, 0, 0, 0, (e + n) / (n - e), -1, 0, 0, (2 * e * n) / (n - e), 0]);
    // biome-ignore format: matrices read best as four columns
    const turn = new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
    this.cam = { eye, x, y, z, f, fit, aspect, view: mul(proj, turn) };
  }
  /** The line of sight through a point of the canvas, both from -1 to 1 with up positive. */
  ray(u: number, v: number): { o: Vec3; d: Vec3 } | null {
    if (!this.cam) return null;
    const { x, y, z, eye, f, fit, aspect } = this.cam;
    const a = (u * aspect) / (f * fit);
    const b = v / (f * fit);
    return {
      o: eye,
      d: unit([x[0] * a + y[0] * b - z[0], x[1] * a + y[1] * b - z[1], x[2] * a + y[2] * b - z[2]]),
    };
  }
  draw(body: Body, look: PalLook) {
    const { gl } = this,
      C = this.cam;
    if (!C) return;
    const L = { ...REST, ...look };
    this.sync(body);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const top = hex(L.tone[0]),
      low = hex(L.tone[1]);
    this.bind(this.ground);
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.bindVertexArray(this.none);
    gl.uniformMatrix4fv(this.ground.at.view, false, C.view);
    gl.uniform3fv(this.ground.at.low, low);
    gl.uniform1f(this.ground.at.dark, L.dark ? 1 : 0);
    gl.bindTexture(gl.TEXTURE_2D, this.map);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    const set = (at: Uniforms) => {
      gl.uniformMatrix4fv(at.view, false, C.view);
      gl.uniform3fv(at.eye, C.eye);
      gl.uniform3fv(at.wob, L.wob);
      gl.uniform4fv(at.poke, L.poke);
      gl.uniform3fv(at.pokeDir, L.pokeDir);
      gl.uniform1f(at.spin, L.spin);
    };
    const { eye, gap, size: r } = body.face;
    const seat = (x: number, z: number): Seat => {
      const { at, n } = body.front(x, z),
        y = unit([-n[0], Math.max(0.4, -n[1]), -n[2] * 0.8]),
        X = unit(cross(y, [0, 0, 1]));
      return { o: at, x: X, y, z: cross(X, y) };
    };
    let at = this.body.at;
    this.bind(this.body);
    set(at);
    gl.uniformMatrix4fv(
      at.model,
      false,
      frame([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0], [1, 1, 1]),
    );
    gl.uniform3fv(at.top, top);
    gl.uniform3fv(at.low, low);
    gl.uniform1f(at.dark, L.dark ? 1 : 0);
    gl.uniform3fv(at.blushA, body.front(-gap - r * 1.25, eye - r * 1.6).at);
    gl.uniform3fv(at.blushB, body.front(gap + r * 1.25, eye - r * 1.6).at);
    gl.uniform1f(at.blushR, r * 1.7);
    gl.uniform1f(at.mid, eye * 0.85);
    gl.bindVertexArray(this.skin.vao);
    gl.drawElements(gl.TRIANGLES, this.skin.count, gl.UNSIGNED_SHORT, 0);
    at = this.part.at;
    this.bind(this.part);
    set(at);
    const put = (m: Mesh, model: Float32Array, col: Vec3, flat = 0) => {
      gl.uniformMatrix4fv(at.model, false, model);
      gl.uniform3fv(at.colour, col);
      gl.uniform1f(at.flat_, flat);
      gl.bindVertexArray(m.vao);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    };
    const ink = hex("#1B1822"),
      lip = hex("#43202E"),
      on = (s: Seat, a: number, b: number, c: number) =>
        ([0, 1, 2] as const).map((i) => s.o[i] + s.x[i] * a + s.y[i] * b + s.z[i] * c) as Vec3;
    for (const side of [-1, 1]) {
      const s = seat(side * gap, eye),
        style = L.face;
      if (style === "smile" || (style === "wink" && side > 0)) {
        put(this.smile, frame(s.x, s.y, s.z, on(s, 0, -0.005, 0), [r, r, r]), ink);
        continue;
      }
      if (style === "sleepy") {
        put(this.lid, frame(s.x, s.y, s.z, on(s, 0, -0.005, 0), [r, r, r]), ink);
        continue;
      }
      const k = style === "wow" ? 1.14 : 1,
        gx = L.gaze[0] * r * 0.25,
        gz = L.gaze[1] * r * 0.25;
      put(this.ball, frame(s.x, s.y, s.z, on(s, gx, 0, gz), [r * 0.78 * k, r * 0.36, r * k]), ink);
      put(
        this.ball,
        frame(s.x, s.y, s.z, on(s, gx * 1.4 - r * 0.2, -r * 0.32, gz * 1.4 + r * 0.36 * k), [
          r * 0.22 * k,
          r * 0.07,
          r * 0.24 * k,
        ]),
        [1, 1, 1],
        1,
      );
    }
    const m = seat(0, eye - r * 0.55);
    if (L.face === "wow")
      put(this.ball, frame(m.x, m.y, m.z, m.o, [r * 0.24, r * 0.12, r * 0.3]), lip);
    else if (L.face === "smile") {
      put(this.ball, frame(m.x, m.y, m.z, m.o, [r * 0.46, r * 0.14, r * 0.42]), lip);
      put(
        this.ball,
        frame(m.x, m.y, m.z, on(m, 0, -r * 0.08, -r * 0.18), [r * 0.28, r * 0.1, r * 0.18]),
        hex("#FF8296"),
        1,
      );
    } else if (L.face === "sleepy")
      put(this.ball, frame(m.x, m.y, m.z, m.o, [r * 0.17, r * 0.1, r * 0.2]), lip);
    else put(this.lid, frame(m.x, m.y, m.z, on(m, 0, -0.003, 0), [r * 0.5, r * 0.5, r * 0.5]), lip);
    gl.bindVertexArray(null);
  }
}

function ballMesh(): Solid {
  const points: number[] = [],
    tris: number[] = [],
    U = 28,
    V = 16;
  for (let v = 0; v <= V; v++)
    for (let u = 0; u <= U; u++) {
      const a = (v / V) * Math.PI,
        b = (u / U) * Math.PI * 2;
      points.push(Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a));
    }
  for (let v = 0; v < V; v++)
    for (let u = 0; u < U; u++) {
      const o = v * (U + 1) + u;
      tris.push(o, o + U + 1, o + 1, o + 1, o + U + 1, o + U + 2);
    }
  return {
    points: new Float32Array(points),
    normals: new Float32Array(points),
    tris: new Uint16Array(tris),
  };
}
/** A curved line for closed eyes and the mouth: up for a smile, down for a resting lid. */
function bowMesh(way: 1 | -1): Solid {
  const points: number[] = [],
    normals: number[] = [],
    tris: number[] = [],
    N = 26,
    R = 10,
    r = 0.23;
  for (let i = 0; i <= N; i++) {
    const t = i / N,
      a = 0.3 + (Math.PI - 0.6) * t,
      c: Vec3 = [Math.cos(a) * 1.05, 0, (Math.sin(a) - 0.6) * 0.9 * way],
      d = unit([-Math.sin(a) * 1.05, 0, Math.cos(a) * 0.9 * way]),
      q = [-d[2], 0, d[0]],
      k = Math.sqrt(1 - (2 * t - 1) ** 14) * 0.999 + 0.001;
    for (let j = 0; j <= R; j++) {
      const b = (j / R) * Math.PI * 2,
        n = [q[0] * Math.cos(b), Math.sin(b), q[2] * Math.cos(b)];
      normals.push(...n);
      points.push(c[0] + n[0] * r * k, n[1] * r * k, c[2] + n[2] * r * k);
    }
  }
  for (let i = 0; i < N; i++)
    for (let j = 0; j < R; j++) {
      const o = i * (R + 1) + j;
      tris.push(o, o + 1, o + R + 1, o + 1, o + R + 2, o + R + 1);
    }
  return {
    points: new Float32Array(points),
    normals: new Float32Array(normals),
    tris: new Uint16Array(tris),
  };
}
