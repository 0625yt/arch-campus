import { PAL_FORMS, type PalColors, type PalFace, type PalForm } from "@/lib/pal";
import { Body, gridOf } from "./body";
import { clamp } from "./forms";
import { Stage, VIEW } from "./stage";
import { sub, unit, type Vec3 } from "./vec";

type Tone = PalColors;
interface Options {
  form: PalForm;
  tone: Tone;
  /** A long press ended: the owner may call become() with another form. */
  onMelt: () => void;
  /** The graphics context went away and the canvas is gone. */
  onLost: () => void;
}
interface Morph {
  from: PalForm;
  to: PalForm;
  /** 0 to 1; half way it is a puddle. */
  t: number;
  /** Stay a puddle while the finger is down. */
  hold: boolean;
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

const MORPH_SECONDS = 0.85;
const MELT_AFTER_SECONDS = 0.55;
/** Pixels a finger may drift before a press becomes a turn. */
const TURN_AFTER = 9;

/** Everything the pal does: springs, melting, blinking and touch. Draws only while it moves. */
export class PalMotion {
  private readonly canvas = document.createElement("canvas");
  private readonly stage: Stage;
  private readonly body: Body;
  private readonly calm = matchMedia("(prefers-reduced-motion: reduce)");
  private readonly off = new AbortController();
  private readonly watchers: { disconnect(): void }[] = [];
  private form: PalForm;
  private tone: Tone;
  // The body is one loose spring per direction: whatever happens is a push, and it wobbles back.
  private readonly at = { z: 0, x: 0, y: 0, dent: 0 };
  private readonly speed = { z: 0, x: 0, y: 0, dent: 0 };
  private spin = 0;
  private yaw = 0;
  private pitch = 0;
  private morph: Morph | null = null;
  private held: Hold | null = null;
  private poke: Vec3 = [0, 0, 0];
  private pokeDir: Vec3 = [0, 1, 0];
  private readonly gaze: [number, number] = [0, 0];
  private aim: [number, number] = [0, 0];
  private blinkUntil = 0;
  private blinksLeft = 0;
  private blinkTimer = 0;
  private startTimer = 0;
  private raf = 0;
  private last = 0;
  /** Slow frames in a row. */
  private late = 0;
  private awakeUntil = 0;

  constructor(
    private readonly box: HTMLElement,
    private readonly options: Options,
  ) {
    this.form = options.form;
    this.tone = options.tone;
    this.stage = new Stage(this.canvas);
    this.body = new Body(this.form);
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
    this.watchers.push(size);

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

  /** Melt and rise as `to`, after `delay` ms. */
  become(to: PalForm, delay = 0) {
    clearTimeout(this.startTimer);
    if (delay) {
      this.startTimer = window.setTimeout(() => this.become(to), delay);
      // Work out the shapes in the pause, so the first frame of the change is not late.
      gridOf("puddle");
      gridOf(to);
      return;
    }
    const { morph } = this;
    if (morph) {
      if (morph.hold) {
        morph.to = to;
        morph.hold = false;
      } else if (morph.to !== to) {
        // Before the puddle it can still aim elsewhere; after it, sink back from the same height.
        if (morph.t < 0.5) morph.to = to;
        else this.morph = { from: morph.to, to, t: 1 - morph.t, hold: false };
      }
    } else if (this.form !== to) {
      if (this.calm.matches) this.body.set(to);
      else this.morph = { from: this.form, to, t: 0, hold: false };
    } else return;
    this.form = to;
    this.wake();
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
    // A phone that cannot keep up gets a thinner coat instead of a stutter.
    this.late = now - this.last > 28 ? this.late + 1 : 0;
    if (this.late > 6 && this.stage.shells > 12) {
      this.stage.shells -= 7;
      this.late = 0;
    }
    this.last = now;
    const { held } = this;
    if (held && !held.moved) {
      held.time += dt;
      if (held.on && held.time > MELT_AFTER_SECONDS && !this.morph && !this.calm.matches) {
        this.morph = { from: this.form, to: this.form, t: 0, hold: true };
        navigator.vibrate?.(12);
      }
    }
    if (this.morph) this.flow(this.morph, dt);
    this.spring(dt);
    if (!held) {
      this.yaw *= Math.exp(-dt * 3.2);
      this.pitch *= Math.exp(-dt * 3.2);
    }
    for (const axis of [0, 1] as const)
      this.gaze[axis] += (this.aim[axis] - this.gaze[axis]) * Math.min(1, dt * 11);
    this.render(now);

    const left =
      [...Object.values(this.at), ...Object.values(this.speed), this.yaw, this.pitch].reduce(
        (sum, value) => sum + Math.abs(value),
        0,
      ) + Math.abs(this.gaze[0] - this.aim[0]);
    const still = !this.held && !this.morph && now > this.awakeUntil && left < 0.02;
    this.raf = still ? 0 : requestAnimationFrame((next) => this.tick(next));
  }

  private flow(morph: Morph, dt: number) {
    const was = morph.t;
    morph.t = Math.min(morph.hold ? 0.5 : 1, morph.t + dt / (morph.hold ? 1.1 : MORPH_SECONDS));
    if (morph.t !== was) {
      this.body.blend(morph.from, morph.to, morph.t);
      if (was < 0.5 && morph.t >= 0.5 && !morph.hold) this.speed.z += 2.2;
    }
    if (!morph.hold)
      this.spin = Math.PI * 2 * (1 - (1 - Math.max(0, (morph.t - 0.35) / 0.65)) ** 3);
    if (morph.t < 1) return;
    this.body.set(morph.to);
    this.morph = null;
    this.spin = 0;
    this.speed.z += 2.6;
    this.blinkSoon(3);
  }

  private spring(dt: number) {
    const { at, speed, held } = this;
    const press = held?.on && !this.morph ? Math.min(0.25, 0.13 + held.time * 0.25) : 0;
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

  private face(now: number): PalFace {
    const { morph, held } = this;
    if (morph && morph.t > 0.06 && morph.t < 0.8) return "sleepy";
    if (held?.on && held.time > 0.06) return "wow";
    if (now < this.blinkUntil) return "sleepy";
    return PAL_FORMS[this.form].face;
  }
  private render(now = performance.now()) {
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
      face: this.face(now),
      ...this.wear(),
      wob: [clamp(at.z, -0.3, 0.35), at.x, at.y],
      poke: [...this.poke, at.dent],
      pokeDir: this.pokeDir,
      spin: this.spin,
      gaze: this.gaze,
    });
  }
  /** Its things shrink away as it sinks and pop out again, dressed for the new form, as it rises. */
  private wear(): { wear: PalForm; grown: number; sunk: number } {
    const { morph } = this;
    if (!morph) return { wear: this.form, grown: 1, sunk: 0 };
    const sunk = Math.sin(Math.PI * morph.t) ** 0.8;
    if (morph.t < 0.5) return { wear: morph.from, grown: 1 - clamp(morph.t / 0.25, 0, 1), sunk };
    const rise = clamp((morph.t - 0.68) / 0.32, 0, 1);
    const grown = rise * (1 + 0.9 * (1 - rise) * Math.sin(rise * Math.PI));
    return { wear: morph.to, grown, sunk };
  }
  /** A few blinks after something happens, then it rests: nothing moves forever. */
  private blinkSoon(count = this.blinksLeft) {
    clearTimeout(this.blinkTimer);
    this.blinksLeft = count;
    if (count <= 0 || this.calm.matches) return;
    this.blinkTimer = window.setTimeout(
      () => {
        const { face } = PAL_FORMS[this.form];
        if (face !== "smile" && face !== "sleepy") {
          this.blinkUntil = performance.now() + 130;
          this.wake(220);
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
    if ((!held.moved && Math.hypot(dx, dy) < TURN_AFTER) || this.morph?.hold) return;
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
    if (this.morph?.hold) {
      // Unless the owner picks another form, it comes back as itself. When the page scrolled away
      // under the finger, nobody asked for a change.
      if (e.type !== "pointercancel") this.options.onMelt();
      this.startTimer = window.setTimeout(() => this.become(this.form), 80);
    } else if (held.on && this.calm.matches && held.time > MELT_AFTER_SECONDS) {
      // Reduced motion: no melting, just the next form.
      if (e.type !== "pointercancel") this.options.onMelt();
    } else if (held.on) this.nudge(0.1);
    this.blinkSoon(3);
    this.wake();
  }
}
