import { PAL_FACE_KEYS, type PalColors, type PalFace } from "@/lib/pal";
import type { Body } from "./body";
import { EYE_INK, EYE_LINE, EYES } from "./faces";
import { BODY, FLOOR, FLOOR_VERT, VERT } from "./shaders";
import { cross, dot, mul, sub, unit, type Vec3 } from "./vec";

export interface PalLook {
  tone: PalColors;
  /** Null draws no eyes: still pictures get theirs on top. */
  face: PalFace | null;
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
export const VIEW = { yaw: -0.05, pitch: 0.1, far: 8.5 };

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Vec3;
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
  private readonly ground: Program;
  private readonly map: WebGLTexture;
  private readonly eyes: WebGLTexture;
  private readonly none: WebGLVertexArrayObject;
  private readonly skin: Mesh;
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
    this.ground = this.program(FLOOR_VERT, FLOOR);
    this.map = gl.createTexture();
    this.eyes = this.eyeSheet();
    this.none = gl.createVertexArray();
    this.skin = this.buffers();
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
  /** Every face on one sheet: a row each, left eye then right. */
  private eyeSheet(): WebGLTexture {
    const { gl } = this,
      cell = 192,
      sheet = document.createElement("canvas"),
      pen = sheet.getContext("2d");
    if (!pen) throw new Error("No 2D canvas");
    sheet.width = cell * 2;
    sheet.height = cell * PAL_FACE_KEYS.length;
    pen.lineCap = "round";
    pen.lineWidth = EYE_LINE;
    pen.strokeStyle = EYE_INK;
    PAL_FACE_KEYS.forEach((face, row) => {
      EYES[face].forEach(({ ink, paint, line, light }, side) => {
        const u = cell / 3.2;
        pen.setTransform(u, 0, 0, u, (side + 0.5) * cell, (row + 0.5) * cell);
        pen.fillStyle = EYE_INK;
        if (ink) pen.fill(new Path2D(ink));
        for (const [path, color] of paint ?? []) {
          pen.fillStyle = color;
          pen.fill(new Path2D(path));
        }
        if (line) pen.stroke(new Path2D(line));
        if (!light) return;
        pen.fillStyle = "#fff";
        pen.fill(new Path2D(light));
      });
    });
    const map = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return map;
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
    const [top, waist, low] = L.tone.map(hex);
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
    const { gap, size } = body.face,
      { at } = this.body,
      seats = seatsOf(body);
    this.bind(this.body);
    gl.enable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    gl.uniformMatrix4fv(at.view, false, C.view);
    gl.uniformMatrix4fv(
      at.model,
      false,
      frame([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0], [1, 1, 1]),
    );
    gl.uniform3fv(at.eye, C.eye);
    gl.uniform3fv(at.wob, L.wob);
    gl.uniform4fv(at.poke, L.poke);
    gl.uniform3fv(at.pokeDir, L.pokeDir);
    gl.uniform1f(at.spin, L.spin);
    gl.uniform3fv(at.top, top);
    gl.uniform3fv(at.waist, waist);
    gl.uniform3fv(at.low, low);
    gl.uniform1f(at.faceRow, L.face ? PAL_FACE_KEYS.indexOf(L.face) : -1);
    gl.uniform1f(at.eyeSize, size);
    const shift = [L.gaze[0] * gap * 0.28, L.gaze[1] * gap * 0.28];
    gl.uniform3fv(
      at["seatO[0]"],
      seats.flatMap(({ o, x, z }) =>
        ([0, 1, 2] as const).map((i) => o[i] + x[i] * shift[0] + z[i] * shift[1]),
      ),
    );
    gl.uniform3fv(
      at["seatX[0]"],
      seats.flatMap(({ x }) => x),
    );
    gl.uniform3fv(
      at["seatZ[0]"],
      seats.flatMap(({ z }) => z),
    );
    gl.bindTexture(gl.TEXTURE_2D, this.eyes);
    gl.bindVertexArray(this.skin.vao);
    gl.drawElements(gl.TRIANGLES, this.skin.count, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }
  /** Where the eyes land on the picture, 0 to 1 from the top left: middle, then right and down. */
  eyeSpots(body: Body): number[][] {
    const { cam } = this;
    if (!cam) return [];
    const { x, y, z, eye, f, fit, aspect } = cam;
    const to = (p: Vec3) => {
      const d = sub(p, eye),
        k = (f * fit) / -dot(d, z);
      return [(1 + (dot(d, x) * k) / aspect) / 2, (1 - dot(d, y) * k) / 2];
    };
    const { size } = body.face;
    return seatsOf(body).map((s) => {
      const move = (a: Vec3, k: number) => s.o.map((v, i) => v + a[i] * k) as Vec3;
      const [cx, cy] = to(s.o),
        [rx, ry] = to(move(s.x, size)),
        [dx, dy] = to(move(s.z, -size));
      return [cx, cy, rx - cx, ry - cy, dx - cx, dy - cy].map((v) => Math.round(v * 1e4) / 1e4);
    });
  }
}

/** The skin under each eye, tilted only part of the way so the eyes stay readable. */
function seatsOf(body: Body): Seat[] {
  const { eye, gap } = body.face;
  return [-gap, gap].map((side) => {
    const { at, n } = body.front(side, eye),
      y = unit([-n[0] * 0.35, Math.max(0.5, -n[1]), -n[2] * 0.5]),
      x = unit(cross(y, [0, 0, 1]));
    return { o: at, x, y, z: cross(x, y) };
  });
}
