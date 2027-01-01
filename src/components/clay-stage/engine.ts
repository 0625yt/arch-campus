import {
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NoToneMapping,
  type Object3D,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  Scene,
  ShadowMaterial,
  Vector2,
  Vector3,
  VSMShadowMap,
  WebGLRenderer,
} from "three";
import { ARCH_TONES, type ArchTone } from "@/lib/course-arch";
import { type ClayBlock, type ClayScene, type ClayTower, GAP, SPREAD } from "./scene";

const SIZE = 2.3;
const RADIUS = 0.78;
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

/** Stiffness and damping of each thing that moves. */
const SPRINGS = {
  on: [120, 15],
  swell: [170, 15],
  fill: [60, 13],
  h: [150, 15],
  place: [110, 20],
  camera: [70, 16.5],
} as const;
type SpringKind = keyof typeof SPRINGS;
interface Spring {
  x: number;
  v: number;
  goal: number;
  kind: SpringKind;
}

interface Part {
  group: Group;
  towerId: string;
  tone?: ArchTone;
  clay?: Mesh<BufferGeometry, MeshPhysicalMaterial>;
  glass?: Mesh<BufferGeometry, MeshPhysicalMaterial>;
  passed?: Mesh<BufferGeometry, MeshPhysicalMaterial>;
  plane?: Plane;
  block?: ClayBlock;
  /** Height in the middle, for its name. */
  y: number;
  leaving: boolean;
}

export interface Spot {
  x: number;
  y: number;
}
export interface StageHooks {
  /** After every picture: where each block's right edge and each tower's top are, in pixels. */
  onDraw: (side: Map<string, Spot>, top: Map<string, Spot>) => void;
  onPick?: (id: string) => void;
  onLost: () => void;
}

/** This many frames in a row this late, and the picture stops gliding. */
const LATE_MS = 140;
const LATE_FRAMES = 4;

/** Clay slabs under one soft light. It draws only while something moves. */
export class ClayEngine {
  private gl: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(20, 1, 1, 200);
  private sun = new DirectionalLight("#ffffff", 1.05);
  private floor: Mesh<PlaneGeometry, ShadowMaterial>;
  private towers = new Map<string, Group>();
  private parts = new Map<string, Part>();
  private springs = new Map<string, Spring>();
  private slabs = new Map<string, BufferGeometry>();
  private spec: ClayScene | null = null;
  private width = 0;
  private height = 0;
  private frame = 0;
  private started = false;
  /** The device cannot keep up: every change is drawn once, in its place. */
  private slow = false;
  private startAt = 0;
  private turn = 0;
  private turnSpeed = 0;
  private tilt = 0;
  private press: { x: number; y: number; from: number; moved: boolean } | null = null;
  private stop = new AbortController();

  constructor(
    private canvas: HTMLCanvasElement,
    private hooks: StageHooks,
    private dark: boolean,
    private still: boolean,
  ) {
    const gl = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.gl = gl;
    // Without a graphics card each frame takes the page's own time, so nothing glides there.
    const info = gl.getContext().getExtension("WEBGL_debug_renderer_info");
    const card = info && gl.getContext().getParameter(info.UNMASKED_RENDERER_WEBGL);
    this.slow = /swiftshader|llvmpipe|software|basic render/i.test(String(card));
    gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = VSMShadowMap;
    gl.localClippingEnabled = true;
    gl.toneMapping = NoToneMapping;
    this.light();
    this.floor = new Mesh(new PlaneGeometry(200, 200), new ShadowMaterial({ color: "#1a2140" }));
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);
    this.paint();
    this.listen();
  }

  /** A small room of bright walls, so the clay has something to reflect. */
  private light() {
    const room = new Scene();
    room.background = new Color("#c9cede").multiplyScalar(0.95);
    const wall = (color: string, power: number, w: number, h: number, at: Vector3) => {
      const mesh = new Mesh(
        new PlaneGeometry(w, h),
        new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide }),
      );
      mesh.position.copy(at);
      mesh.lookAt(0, 0, 0);
      room.add(mesh);
    };
    wall("#ffffff", 2.9, 9, 9, new Vector3(-3, 10, 4));
    wall("#ffffff", 1.6, 5, 12, new Vector3(-11, 3, 3));
    wall("#dfe6ff", 1.1, 6, 10, new Vector3(11, 2, 1));
    wall("#8f95a8", 0.5, 20, 20, new Vector3(0, -10, 0));
    const maker = new PMREMGenerator(this.gl);
    this.scene.environment = maker.fromScene(room, 0.03).texture;
    maker.dispose();
    release(room);

    const { sun } = this;
    sun.castShadow = true;
    // A softer shadow costs the most on a device without a graphics card.
    sun.shadow.mapSize.setScalar(this.slow ? 512 : 1024);
    sun.shadow.radius = 16;
    sun.shadow.blurSamples = this.slow ? 8 : 25;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, {
      left: -13,
      right: 13,
      top: 13,
      bottom: -13,
      near: 1,
      far: 60,
    });
    sun.position.set(-7, 19, 8);
    this.scene.add(sun, sun.target);
  }

  private listen() {
    const { canvas } = this;
    const on = { signal: this.stop.signal };
    canvas.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button) return;
        this.press = { x: e.clientX, y: e.clientY, from: this.turn, moved: false };
      },
      on,
    );
    // On the window, so a finger that leaves the picture still lets go of it.
    window.addEventListener(
      "pointermove",
      (e) => {
        const { press } = this;
        if (!press) return;
        const dx = e.clientX - press.x;
        if (!press.moved && Math.hypot(dx, e.clientY - press.y) < 7) return;
        press.moved = true;
        if (this.still || this.slow) return;
        this.turn = press.from + clamp(dx * 0.008, -1.2, 1.2);
        this.run();
      },
      on,
    );
    window.addEventListener(
      "pointerup",
      (e) => {
        const { press } = this;
        this.press = null;
        if (!press) return;
        if (press.moved) this.run();
        else {
          const id = this.hit(e.clientX, e.clientY);
          if (id) this.hooks.onPick?.(id);
        }
      },
      on,
    );
    window.addEventListener(
      "pointercancel",
      () => {
        this.press = null;
        this.run();
      },
      on,
    );
    canvas.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerType === "mouse" && this.hooks.onPick)
          canvas.style.cursor = this.hit(e.clientX, e.clientY) ? "pointer" : "";
      },
      on,
    );
    canvas.addEventListener(
      "webglcontextlost",
      (e) => {
        e.preventDefault();
        this.hooks.onLost();
      },
      on,
    );
  }

  setTheme(dark: boolean) {
    if (dark === this.dark) return;
    this.dark = dark;
    this.paint();
    this.draw();
  }

  setStill(still: boolean) {
    this.still = still;
    this.run();
  }

  resize(width: number, height: number) {
    if (!width || !height || (width === this.width && height === this.height)) return;
    this.width = width;
    this.height = height;
    this.gl.setSize(width, height, false);
    this.aim();
    for (const [key, spring] of this.springs) if (key.startsWith("camera:")) settle(spring);
    this.draw();
  }

  /** Lets the blocks fall in, once the picture is on the screen. */
  start(fall: boolean) {
    if (this.started) return;
    this.started = true;
    this.startAt = performance.now();
    if (!fall || this.still || this.slow)
      for (const spring of this.springs.values()) settle(spring);
    this.run();
  }

  set(spec: ClayScene) {
    this.spec = spec;
    const seen = new Set<string>();
    for (const tower of spec.towers) {
      let group = this.towers.get(tower.id);
      if (!group) {
        group = new Group();
        this.towers.set(tower.id, group);
        this.scene.add(group);
      }
      this.aimAt(`place:${tower.id}:x`, tower.x ?? 0, "place", true);
      this.aimAt(`place:${tower.id}:z`, tower.z ?? 0, "place", true);
      this.aimAt(`grow:${tower.id}`, tower.on ? 1 : 0, "swell", true);
      if (tower.pieces) {
        seen.add(tower.id);
        if (!this.parts.has(tower.id)) this.sculpt(tower, group);
        this.aimAt(`on:${tower.id}`, 1, "on");
      }
      for (const block of tower.blocks ?? []) {
        seen.add(block.id);
        const part = this.parts.get(block.id) ?? this.build(block, tower.id);
        if (part.towerId !== tower.id) {
          group.add(part.group);
          part.towerId = tower.id;
        } else if (!part.group.parent) group.add(part.group);
        part.block = block;
        part.tone = block.tone;
        part.leaving = false;
        this.aimAt(`on:${block.id}`, 1, "on");
        this.aimAt(`swell:${block.id}`, block.on ? 1 : 0, "swell");
        this.aimAt(`fill:${block.id}`, block.tone ? (block.fill ?? 1) : 0, "fill", true);
        this.aimAt(`h:${block.id}`, block.h, "h", true);
      }
    }
    for (const [id, part] of this.parts)
      if (!seen.has(id)) {
        part.leaving = true;
        this.aimAt(`on:${id}`, 0, "on");
      }
    this.aim();
    if (this.started) this.run();
    else this.draw();
  }

  /** `known` springs start at their goal; the others start at zero. */
  private aimAt(key: string, goal: number, kind: SpringKind, known = false) {
    const spring = this.springs.get(key);
    if (spring) spring.goal = goal;
    else this.springs.set(key, { x: known ? goal : 0, v: 0, goal, kind });
  }

  private aim() {
    const view = this.spec?.view;
    if (!view || !this.width) return;
    const tall = Math.max(view.tall, (view.wide * this.height) / this.width);
    this.aimAt("camera:tall", tall, "camera", true);
    this.aimAt("camera:y", view.y, "camera", true);
    this.aimAt("camera:elevation", view.elevation, "camera", true);
    this.aimAt("camera:sx", view.sx ?? 0.5, "camera", true);
  }

  private run() {
    if (!this.started) return;
    if (this.still || this.slow) {
      for (const spring of this.springs.values()) settle(spring);
      this.turn = 0;
      this.turnSpeed = 0;
      this.sweep();
      this.draw();
      return;
    }
    if (this.frame) return;
    let last = performance.now();
    let late = 0;
    const step = (now: number) => {
      late = now - last > LATE_MS ? late + 1 : 0;
      if (late >= LATE_FRAMES) {
        this.slow = true;
        this.frame = 0;
        this.run();
        return;
      }
      const dt = Math.min(0.032, Math.max(0, now - last) / 1000) / 2;
      last = now;
      let busy = this.press?.moved ?? false;
      for (const [key, spring] of this.springs) {
        if (spring.kind === "on" && now - this.startAt < this.waitFor(key.slice(3))) {
          busy = true;
          continue;
        }
        const [stiff, damp] = SPRINGS[spring.kind];
        for (let n = 0; n < 2; n++) {
          spring.v += ((spring.goal - spring.x) * stiff - spring.v * damp) * dt;
          spring.x += spring.v * dt;
        }
        if (Math.abs(spring.goal - spring.x) > 0.002 || Math.abs(spring.v) > 0.01) busy = true;
        else settle(spring);
      }
      if (!this.press?.moved) {
        for (let n = 0; n < 2; n++) {
          this.turnSpeed += ((this.tilt - this.turn) * 38 - this.turnSpeed * 8) * dt;
          this.turn += this.turnSpeed * dt;
        }
        if (Math.abs(this.tilt - this.turn) > 0.002 || Math.abs(this.turnSpeed) > 0.01) busy = true;
        else {
          this.turn = this.tilt;
          this.turnSpeed = 0;
        }
      }
      this.sweep();
      this.draw();
      this.frame = busy ? requestAnimationFrame(step) : 0;
    };
    this.frame = requestAnimationFrame(step);
  }

  /** Blocks land one after another, the lowest first. */
  private waitFor(id: string): number {
    const towers = this.spec?.towers ?? [];
    for (let t = 0; t < towers.length; t++) {
      if (towers[t].id === id) return t * 50;
      const at = towers[t].blocks?.findIndex((block) => block.id === id) ?? -1;
      if (at >= 0) return t * 70 + at * 85;
    }
    return 0;
  }

  /** Throws away what has finished leaving. */
  private sweep() {
    for (const [id, part] of this.parts) {
      if (!part.leaving || (this.springs.get(`on:${id}`)?.x ?? 0) > 0.01) continue;
      part.group.removeFromParent();
      release(part.group, this.slabs);
      this.parts.delete(id);
      for (const key of ["on", "swell", "fill", "h"]) this.springs.delete(`${key}:${id}`);
    }
    const kept = new Set(this.spec?.towers.map((tower) => tower.id));
    for (const [id, group] of this.towers)
      if (!kept.has(id) && !group.children.length) {
        group.removeFromParent();
        this.towers.delete(id);
        this.springs.delete(`place:${id}:x`);
        this.springs.delete(`place:${id}:z`);
        this.springs.delete(`grow:${id}`);
      }
  }

  /** A rounded square with a soft rim, built ring by ring so its normals are exact. */
  private slab(h: number, size = SIZE, radius = RADIUS): BufferGeometry {
    const key = `${h.toFixed(3)},${size},${radius}`;
    const known = this.slabs.get(key);
    if (known) return known;
    const bevel = Math.min(0.27, h * 0.42, radius * 0.8);
    const corner = size / 2 - radius;
    const per = 14;
    const rim = 9;
    const rings: Array<[inset: number, y: number, out: number, up: number]> = [];
    for (const side of [1, -1])
      for (let n = 0; n <= rim; n++) {
        const t = side > 0 ? (Math.PI / 2) * (1 - n / rim) : (-Math.PI / 2) * (n / rim);
        rings.push([
          bevel * (1 - Math.cos(t)),
          side * (h / 2 - bevel) + bevel * Math.sin(t),
          Math.cos(t),
          Math.sin(t),
        ]);
      }
    const around = per * 4 + 4;
    const position: number[] = [];
    const normal: number[] = [];
    const index: number[] = [];
    for (const [inset, y, out, up] of rings)
      for (let q = 0; q < 4; q++)
        for (let n = 0; n <= per; n++) {
          const a = ((q + n / per) * Math.PI) / 2;
          const x = Math.cos(a);
          const z = Math.sin(a);
          const sx = q === 0 || q === 3 ? 1 : -1;
          const sz = q < 2 ? 1 : -1;
          position.push(sx * corner + x * (radius - inset), y, sz * corner + z * (radius - inset));
          normal.push(x * out, up, z * out);
        }
    for (let k = 0; k < rings.length - 1; k++)
      for (let n = 0; n < around; n++) {
        const a = k * around + n;
        const b = k * around + ((n + 1) % around);
        index.push(a, b, a + around, b, b + around, a + around);
      }
    for (const up of [1, -1]) {
      const middle = position.length / 3;
      const ring = up > 0 ? 0 : rings.length - 1;
      position.push(0, (up * h) / 2, 0);
      normal.push(0, up, 0);
      for (let n = 0; n < around; n++) {
        const a = ring * around + n;
        const b = ring * around + ((n + 1) % around);
        index.push(middle, up > 0 ? b : a, up > 0 ? a : b);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(normal, 3));
    geometry.setIndex(index);
    this.slabs.set(key, geometry);
    return geometry;
  }

  private mesh(geometry: BufferGeometry, material: MeshPhysicalMaterial, id: string) {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = !material.transparent;
    mesh.userData.id = id;
    this.tint(material);
    return mesh;
  }

  private build(block: ClayBlock, towerId: string): Part {
    const group = new Group();
    const own = () => this.slab(0.5).clone();
    const plane = new Plane(new Vector3(0, 1, 0), 0);
    const part: Part = {
      group,
      towerId,
      y: 0,
      leaving: false,
      clay: this.mesh(own(), clay(), block.id),
      glass: this.mesh(own(), glass(), block.id),
      passed: this.mesh(own(), clay([plane]), block.id),
      plane,
    };
    if (part.clay && part.glass && part.passed) {
      part.passed.castShadow = false;
      group.add(part.clay, part.glass, part.passed);
    }
    this.parts.set(block.id, part);
    return part;
  }

  private sculpt(tower: ClayTower, parent: Group) {
    const group = new Group();
    for (const [h, size, x, y, z, turn = 0, tilt = 0, white] of tower.pieces ?? []) {
      const material = clay();
      material.color.set(white ? "#ffffff" : ARCH_TONES[tower.tone ?? "blue"]);
      const mesh = this.mesh(this.slab(h, size, Math.min(RADIUS, size * 0.32)), material, tower.id);
      mesh.position.set(x, y, z);
      mesh.rotation.set(tilt, turn, 0);
      group.add(mesh);
    }
    parent.add(group);
    this.parts.set(tower.id, { group, towerId: tower.id, y: 0, leaving: false });
  }

  /** Any height, while the round rims stay round. */
  private stretch(mesh: Mesh<BufferGeometry>, h: number, w: number) {
    const tall = Math.max(0.42, h);
    if (Math.abs((mesh.userData.h ?? 0.5) - tall) > 0.002) {
      const from = this.slab(0.5).getAttribute("position");
      const to = mesh.geometry.getAttribute("position") as Float32BufferAttribute;
      const grow = (tall - 0.5) / 2;
      for (let n = 0; n < from.count; n++) {
        const y = from.getY(n);
        to.setY(n, y + Math.sign(y) * grow);
      }
      to.needsUpdate = true;
      mesh.geometry.computeBoundingSphere();
      mesh.userData.h = tall;
    }
    mesh.scale.set(w, h / tall, w);
  }

  private tint(material: MeshPhysicalMaterial) {
    const { dark } = this;
    if (material.transparent) {
      material.opacity = dark ? 0.24 : 0.42;
      material.color.set(dark ? "#b4c0ea" : "#cdd8f4");
      material.envMapIntensity = dark ? 0.8 : 1.1;
    } else material.envMapIntensity = dark ? 0.78 : 0.88;
  }

  private paint() {
    this.floor.material.opacity = this.dark ? 0.5 : 0.17;
    // Ink blue on white paper, but on a dark page a blue shadow would glow.
    this.floor.material.color.set(this.dark ? "#000000" : "#1a2140");
    this.sun.intensity = this.dark ? 0.95 : 1.05;
    this.scene.traverse((node) => {
      if (node instanceof Mesh && node.material instanceof MeshPhysicalMaterial)
        this.tint(node.material);
    });
  }

  private at(key: string) {
    return this.springs.get(key)?.x ?? 0;
  }

  /** Falls in with a bounce, shrinks away. Returns how much of it is there. */
  private enter(id: string, part: Part, y: number): number {
    const spring = this.springs.get(`on:${id}`);
    const on = spring?.x ?? 0;
    const shown = clamp(on * (part.leaving ? 1 : 2.6), 0, 1);
    const squash = clamp((spring?.v ?? 0) * 0.018, -0.12, 0.12);
    part.group.visible = shown > 0.01;
    part.group.position.y = y + (part.leaving ? 0 : Math.abs(1 - on) * 3.4);
    part.group.scale.set(
      shown * (1 - squash * 0.6),
      shown * (1 + squash),
      shown * (1 - squash * 0.6),
    );
    return shown;
  }

  private layout(tower: ClayTower): number {
    const group = this.towers.get(tower.id);
    if (!group) return 0;
    group.position.set(this.at(`place:${tower.id}:x`), 0, this.at(`place:${tower.id}:z`));
    const single = (this.spec?.towers.length ?? 1) === 1;
    group.rotation.y = (tower.turn ?? -0.62) + this.turn * (single ? 1 : 0.5);
    const grow = clamp(this.at(`grow:${tower.id}`), -0.1, 1.15);
    group.scale.setScalar(1 + grow * 0.14);
    if (tower.pieces) {
      const part = this.parts.get(tower.id);
      if (part) this.enter(tower.id, part, grow * 0.25);
      return 0;
    }
    const pale = new Color(this.dark ? "#2a2d38" : "#eef0f6");
    let y = 0;
    let before = 0;
    (tower.blocks ?? []).forEach((block, i) => {
      const part = this.parts.get(block.id);
      if (!part?.clay || !part.glass || !part.passed || !part.plane) return;
      const swell = clamp(this.at(`swell:${block.id}`), -0.1, 1.2);
      const h = Math.max(0.12, this.at(`h:${block.id}`) * (1 + swell * 0.3));
      const w = 1 + swell * 0.12;
      if (i) y += GAP + swell * SPREAD + before * SPREAD;
      before = clamp(swell, 0, 1.1);
      part.y = y + h / 2;
      y += h;
      if (!this.enter(block.id, part, part.y)) return;
      const fill = clamp(this.at(`fill:${block.id}`), 0, 1);
      const full = fill > 0.985;
      const inner = w * (full ? 1 : 0.965);
      part.clay.visible = fill > 0.02;
      part.glass.visible = !full;
      if (part.clay.visible && part.tone) {
        this.stretch(part.clay, h * fill, inner);
        part.clay.position.y = -h / 2 + (h * fill) / 2;
        const color = part.clay.material.color.set(ARCH_TONES[part.tone]);
        if (block.soft)
          color.lerp(pale, block.soft * (this.dark ? 1.3 : 1) * (1 - clamp(swell, 0, 1)));
      }
      if (part.glass.visible) this.stretch(part.glass, h, w);
      part.passed.visible = Boolean(block.passed && part.tone && full);
      if (part.passed.visible && part.tone && block.passed) {
        this.stretch(part.passed, h * 1.004, w * 1.004);
        part.passed.material.color.set(ARCH_TONES[part.tone]).multiplyScalar(0.74);
        // The day runs from the top down, so what has passed is the upper part.
        part.plane.constant = -(part.group.position.y + h / 2 - h * block.passed);
      }
    });
    return y * (1 + grow * 0.14);
  }

  private draw() {
    const { spec, width, height, camera } = this;
    if (!spec || !width || this.gl.getContext().isContextLost()) return;
    const tops = new Map<string, number>();
    for (const tower of spec.towers) tops.set(tower.id, this.layout(tower));
    for (const [id, part] of this.parts) if (part.leaving) this.enter(id, part, part.y);

    const distance = this.at("camera:tall") / 2 / Math.tan((camera.fov * Math.PI) / 360);
    const lookY = this.at("camera:y");
    const elevation = this.at("camera:elevation");
    camera.aspect = width / height;
    camera.position.set(0, lookY + Math.sin(elevation) * distance, Math.cos(elevation) * distance);
    camera.lookAt(0, lookY, 0);
    camera.setViewOffset(width, height, (0.5 - this.at("camera:sx")) * width, 0, width, height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.gl.render(this.scene, camera);

    const put = (x: number, y: number, z: number): Spot => {
      const point = new Vector3(x, y, z).project(camera);
      return { x: ((point.x + 1) / 2) * width, y: ((1 - point.y) / 2) * height };
    };
    const side = new Map<string, Spot>();
    const top = new Map<string, Spot>();
    for (const tower of spec.towers) {
      const x = this.at(`place:${tower.id}:x`);
      const z = this.at(`place:${tower.id}:z`);
      top.set(
        tower.id,
        tower.pieces ? put(x, 0, z + 1.7) : put(x, (tops.get(tower.id) ?? 0) + 0.15, z - 1.2),
      );
      for (const block of tower.blocks ?? [])
        side.set(block.id, put(x + 1.55, this.parts.get(block.id)?.y ?? 0, z));
    }
    this.hooks.onDraw(side, top);
  }

  private hit(clientX: number, clientY: number): string | null {
    const box = this.canvas.getBoundingClientRect();
    const at = new Vector2(
      ((clientX - box.left) / box.width) * 2 - 1,
      1 - ((clientY - box.top) / box.height) * 2,
    );
    if (Math.abs(at.x) > 1 || Math.abs(at.y) > 1) return null;
    const ray = new Raycaster();
    ray.setFromCamera(at, this.camera);
    const meshes: Object3D[] = [];
    for (const part of this.parts.values())
      if (part.group.visible && !part.leaving)
        for (const mesh of part.group.children) if (mesh.visible) meshes.push(mesh);
    return ray.intersectObjects(meshes, false)[0]?.object.userData.id ?? null;
  }

  dispose() {
    this.stop.abort();
    cancelAnimationFrame(this.frame);
    release(this.scene);
    for (const slab of this.slabs.values()) slab.dispose();
    this.scene.environment?.dispose();
    this.sun.dispose();
    this.gl.dispose();
    // Browsers keep only so many contexts; give this one back now, not at garbage collection.
    this.gl.forceContextLoss();
  }
}

const settle = (spring: Spring) => {
  spring.x = spring.goal;
  spring.v = 0;
};
const clay = (clippingPlanes: Plane[] | null = null) =>
  new MeshPhysicalMaterial({
    roughness: 0.52,
    metalness: 0,
    sheen: 0.35,
    sheenRoughness: 0.6,
    sheenColor: new Color("#ffffff"),
    clippingPlanes,
  });
const glass = () =>
  new MeshPhysicalMaterial({
    roughness: 0.08,
    metalness: 0,
    transparent: true,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    depthWrite: false,
  });

/** Frees what a node holds on the graphics card, except the shared slabs. */
function release(root: Object3D, shared?: Map<string, BufferGeometry>) {
  const keep = new Set(shared?.values());
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    if (!keep.has(node.geometry)) node.geometry.dispose();
    for (const material of [node.material].flat()) material.dispose();
  });
}
