import type { PalColors, PalFace } from "@/lib/pal";
import { Body, gridOf, prepareGrid, type Shape } from "./body";
import { clamp } from "./forms";
import { Stage, VIEW } from "./stage";
import { sub, unit, type Vec3 } from "./vec";

type Tone = PalColors;
interface Options {
  tone: Tone;
  face: PalFace;
  /** A long press ended: the owner may call feel() with another face. */
  onMelt: () => void;
  /** The graphics context went away and the canvas is gone. */
  onLost: () => void;
}
/** The body on its way to a pose, or down into a puddle. */
interface Flow {
  to: PalFace | "puddle";
  /** 0 to 1. */
  t: number;
  seconds: number;
}
interface Hold {
  id: number;
  x: number;
  y: number;
  /** The finger is on the pal, not beside it. */
  on: boolean;
  time: number;
  moved: boolean;
  yaw: number;
  pitch: number;
  lean: number;
}

/** How long to work on coming poses in one go, and how often. */
const PREPARE_MS = 4;
const PREPARE_EVERY_MS = 24;
const FEEL_SECONDS = 0.42;
const MELT_SECONDS = 0.6;
/** One eyelid down or up. */
const LID_SECONDS = 0.075;
const MELT_AFTER_SECONDS = 0.55;
/** Pixels a finger may drift before a press becomes a turn. */
const TURN_AFTER = 9;

/** Everything the pal does: springs, faces, melting, blinking and touch. Draws only while it moves. */
export class PalMotion {
  private readonly canvas = document.createElement("canvas");
  private readonly stage: Stage;
  private readonly body: Body;
  private readonly calm = matchMedia("(prefers-reduced-motion: reduce)");
  private readonly off = new AbortController();
  private readonly watchers: { disconnect(): void }[] = [];
  private tone: Tone;
  private mood: PalFace;
  /** The eyes on show. They change behind closed lids, a moment after the mood. */
  private eyes: PalFace;
  private lid = 1;
  private blinking = false;
  // The body is one loose spring per direction: whatever happens is a push, and it wobbles back.
  private readonly at = { z: 0, x: 0, y: 0, dent: 0 };
  private readonly speed = { z: 0, x: 0, y: 0, dent: 0 };
  private yaw = 0;
  private pitch = 0;
  private flow: Flow | null = null;
  /** A puddle under the finger, or on its way to be one. */
  private melted = false;
  private held: Hold | null = null;
  private poke: Vec3 = [0, 0, 0];
  private pokeDir: Vec3 = [0, 1, 0];
  private readonly gaze: [number, number] = [0, 0];
  private aim: [number, number] = [0, 0];
  private blinksLeft = 0;
  private blinkTimer = 0;
  private startTimer = 0;
  private prepareTimer = 0;
  private raf = 0;
  private last = 0;
  private awakeUntil = 0;

  constructor(
    private readonly box: HTMLElement,
    private readonly options: Options,
  ) {
    this.tone = options.tone;
    this.mood = options.face;
    this.eyes = options.face;
    this.stage = new Stage(this.canvas);
    this.body = new Body(this.mood);
    this.resize();
    box.append(this.canvas);

    const { signal } = this.off;
    this.canvas.addEventListener(
      "webglcontextlost",
      () => {
        this.close();
        options.onLost();
      },
      { signal },
    );
    box.addEventListener("pointerdown", (e) => this.down(e), { signal });
    box.addEventListener("pointermove", (e) => this.move(e), { signal });
    box.addEventListener("pointerup", (e) => this.up(e), { signal });
    box.addEventListener("pointercancel", (e) => this.up(e), { signal });
    box.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
    const size = new ResizeObserver(() => {
      this.resize();
      this.render();
    });
    size.observe(box);
    const theme = new MutationObserver(() => this.render());
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    this.watchers.push(size, theme);

    this.render();
    this.blinkSoon(2);
    this.nudge(0.12);
  }

  close() {
    this.off.abort();
    for (const watcher of this.watchers) watcher.disconnect();
    cancelAnimationFrame(this.raf);
    clearTimeout(this.blinkTimer);
    clearTimeout(this.startTimer);
    clearTimeout(this.prepareTimer);
    this.raf = -1; // wake() does nothing from here on.
    this.canvas.remove();
    this.stage.close();
  }

  paint(tone: Tone) {
    if (tone === this.tone) return;
    this.tone = tone;
    this.nudge(0.1);
    this.wake();
  }

  /** Pull another face with the whole body, after `delay` ms. */
  feel(face: PalFace, delay = 0) {
    clearTimeout(this.startTimer);
    if (delay) {
      this.startTimer = window.setTimeout(() => this.feel(face), delay);
      // Work out the pose in the pause, so the first frame of the change is not late.
      gridOf(face);
      return;
    }
    if (face === this.mood && !this.melted) return;
    // Under a finger it stays a puddle, and comes back with this face.
    if (this.held && this.melted) {
      this.mood = face;
      return;
    }
    const rising = this.melted;
    this.mood = face;
    this.melted = false;
    if (this.calm.matches) {
      this.flow = null;
      this.body.set(face);
      this.eyes = face;
    } else {
      this.go(face, rising ? MELT_SECONDS : FEEL_SECONDS);
      // A crouch before the change, so it comes from the belly.
      this.speed.z += rising ? 2.4 : -1.7;
      this.speed.x += face === "wink" ? 1.1 : 0;
    }
    this.blinkSoon(3);
    this.wake();
  }
  private go(to: Flow["to"], seconds: number) {
    this.body.hold();
    this.flow = { to, t: 0, seconds };
  }

  /**
   * Works out these poses ahead, so changing to one is never late. A few milliseconds at a time:
   * the page keeps answering touches in between.
   */
  prepare(shapes: readonly Shape[]) {
    const [shape, ...rest] = shapes;
    if (!shape) return;
    this.prepareTimer = window.setTimeout(
      () => this.prepare(prepareGrid(shape, PREPARE_MS) ? rest : shapes),
      PREPARE_EVERY_MS,
    );
  }

  private resize() {
    const { width, height } = this.box.getBoundingClientRect();
    const sharpness = Math.min(2, devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.round(width * sharpness));
    this.canvas.height = Math.max(1, Math.round(height * sharpness));
  }
  private nudge(force: number) {
    if (this.calm.matches) return;
    this.speed.z -= force * 24;
    this.wake();
  }
  private wake(ms = 600) {
    this.awakeUntil = Math.max(this.awakeUntil, performance.now() + ms);
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame((now) => this.tick(now));
  }

  private tick(now: number) {
    const dt = clamp((now - this.last) / 1000, 0.001, 0.034);
    this.last = now;
    const { held } = this;
    if (held && !held.moved) {
      held.time += dt;
      if (held.on && held.time > MELT_AFTER_SECONDS && !this.melted && !this.calm.matches) {
        this.melted = true;
        this.go("puddle", MELT_SECONDS * 1.6);
        navigator.vibrate?.(12);
      }
    }
    if (this.flow) this.pour(this.flow, dt);
    this.spring(dt);
    this.look(dt);
    if (!held) {
      this.yaw *= Math.exp(-dt * 3.2);
      this.pitch *= Math.exp(-dt * 3.2);
    }
    for (const axis of [0, 1] as const)
      this.gaze[axis] += (this.aim[axis] - this.gaze[axis]) * Math.min(1, dt * 11);
    this.render();

    const left =
      [...Object.values(this.at), ...Object.values(this.speed), this.yaw, this.pitch].reduce(
        (sum, value) => sum + Math.abs(value),
        0,
      ) + Math.abs(this.gaze[0] - this.aim[0]);
    const still =
      !this.held && !this.flow && this.settled() && now > this.awakeUntil && left < 0.02;
    this.raf = still ? 0 : requestAnimationFrame((next) => this.tick(next));
  }

  private pour(flow: Flow, dt: number) {
    flow.t = Math.min(1, flow.t + dt / flow.seconds);
    const { t } = flow;
    this.body.flow(flow.to, t * t * (3 - 2 * t));
    if (t < 1) return;
    this.flow = null;
    // It arrives with a little too much speed and wobbles.
    if (flow.to !== "puddle") this.speed.z += 1.5;
  }

  private spring(dt: number) {
    const { at, speed, held } = this;
    const press = held?.on && !this.melted ? Math.min(0.25, 0.13 + held.time * 0.25) : 0;
    const pulls = [
      ["z", 0, 190, 8],
      ["x", held?.lean ?? 0, 150, 8],
      ["y", 0, 150, 8],
      ["dent", press, held?.on ? 260 : 210, held?.on ? 26 : 9],
    ] as const;
    const h = dt / 4;
    for (let i = 0; i < 4; i++)
      for (const [axis, to, stiff, drag] of pulls) {
        speed[axis] += (-stiff * (at[axis] - to) - drag * speed[axis]) * h;
        at[axis] += speed[axis] * h;
      }
  }

  /** Which eyes it wants right now. */
  private gazeOf(): PalFace {
    if (this.melted) return "sleepy";
    return this.held?.on && this.held.time > 0.06 ? "wow" : this.mood;
  }
  private settled(): boolean {
    return this.lid === 1 && !this.blinking && this.eyes === this.gazeOf();
  }
  /** Lids: close, change the eyes behind them, open. */
  private look(dt: number) {
    const want = this.gazeOf();
    if (this.calm.matches) this.eyes = want;
    else if (this.eyes !== want || this.blinking) {
      this.lid = Math.max(0, this.lid - dt / LID_SECONDS);
      if (this.lid) return;
      this.eyes = want;
      this.blinking = false;
    } else this.lid = Math.min(1, this.lid + dt / (LID_SECONDS * 1.6));
  }
  private render() {
    const { stage, canvas, at } = this;
    stage.camera(
      VIEW.yaw + this.yaw,
      VIEW.pitch + this.pitch,
      VIEW.far,
      canvas.width,
      canvas.height,
    );
    stage.draw(this.body, {
      tone: this.tone,
      face: this.eyes,
      lid: this.lid,
      dark: document.documentElement.dataset.theme === "dark",
      wob: [clamp(at.z, -0.3, 0.35), at.x, at.y],
      poke: [...this.poke, at.dent],
      pokeDir: this.pokeDir,
      gaze: this.gaze,
    });
  }
  /** A few blinks after something happens, then it rests: nothing moves forever. */
  private blinkSoon(count = this.blinksLeft) {
    clearTimeout(this.blinkTimer);
    this.blinksLeft = count;
    if (count <= 0 || this.calm.matches) return;
    this.blinkTimer = window.setTimeout(
      () => {
        if (this.mood !== "smile" && this.mood !== "sleepy") {
          this.blinking = true;
          this.wake(320);
        }
        this.blinkSoon(count - 1);
      },
      // Uneven pauses, so it does not look like a clock.
      1700 + ((performance.now() * 7) % 2200),
    );
  }

  private down(e: PointerEvent) {
    if (e.button || this.held) return;
    this.box.setPointerCapture(e.pointerId);
    const r = this.box.getBoundingClientRect();
    const sight = this.stage.ray(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      1 - ((e.clientY - r.top) / r.height) * 2,
    );
    const hit = sight && this.body.pick(sight.o, sight.d);
    this.held = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      on: Boolean(hit),
      time: 0,
      moved: false,
      yaw: this.yaw,
      pitch: this.pitch,
      lean: 0,
    };
    if (sight && hit) {
      const inward = unit(sub([0, 0, 0.7], hit));
      const push = (i: 0 | 1 | 2) => sight.d[i] * 0.6 + inward[i] * 0.4;
      this.poke = hit;
      this.pokeDir = unit([push(0), push(1), push(2)]);
      this.aim = [clamp(hit[0] * 1.4, -1, 1), clamp((hit[2] - 0.75) * 1.5, -1, 1)];
    }
    this.wake();
  }
  private move(e: PointerEvent) {
    const { held } = this;
    if (held?.id !== e.pointerId) return;
    const dx = e.clientX - held.x;
    const dy = e.clientY - held.y;
    if ((!held.moved && Math.hypot(dx, dy) < TURN_AFTER) || this.melted) return;
    held.moved = true;
    held.on = false;
    held.lean = clamp(dx * 0.0011, -0.14, 0.14);
    this.yaw = held.yaw - dx * 0.011;
    this.pitch = clamp(held.pitch + dy * 0.005, -0.1, 0.7);
    this.wake();
  }
  private up(e: PointerEvent) {
    const { held } = this;
    if (held?.id !== e.pointerId) return;
    this.held = null;
    this.aim = [0, 0];
    if (this.melted) {
      // Unless the owner picks another face, it comes back as itself. When the page scrolled away
      // under the finger, nobody asked for a change.
      if (e.type !== "pointercancel") this.options.onMelt();
      this.startTimer = window.setTimeout(() => this.feel(this.mood), 80);
    } else if (held.on && this.calm.matches && held.time > MELT_AFTER_SECONDS) {
      // Reduced motion: no melting, just the next face.
      if (e.type !== "pointercancel") this.options.onMelt();
    } else if (held.on) this.nudge(0.1);
    this.blinkSoon(3);
    this.wake();
  }
}
