"use client";

import Link from "next/link";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ARCH_TONES } from "@/lib/course-arch";
import { cn } from "@/lib/utils";
import styles from "./clay-stage.module.css";
import type { ClayEngine, Spot } from "./engine";
import { type ClayScene, spaceOut } from "./scene";

/** Height two lines of a name need, and how far apart two names of one row may stand, in px. */
const TWO_LINES = 35;
const SAME_ROW = 34;
const LATE_MS = 2500;

export interface ClayLabel {
  /** The block it stands beside, or the tower it stands above (below, for a sculpture). */
  id: string;
  at: "side" | "top" | "below";
  content: ReactNode;
  on?: boolean;
  /** Read out instead of the content. */
  name?: string;
  /** Where it leads. With this it is a link; without it, a button that picks. */
  href?: string;
  /** Only words, even where the others are buttons. */
  plain?: boolean;
}

/**
 * Clay blocks in real 3D, with their names as ordinary text on top. The names are buttons when
 * `onPick` is given, so a keyboard or a screen reader never needs the picture. Without WebGL the
 * same names become a plain list.
 */
export function ClayStage({
  scene,
  labels = [],
  onPick,
  fall = true,
  label,
  className,
  style,
}: {
  scene: ClayScene;
  labels?: ClayLabel[];
  onPick?: (id: string) => void;
  /** Let the blocks fall in.  */
  fall?: boolean;
  label: string;
  className?: string;
  style?: CSSProperties;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<ClayEngine | null>(null);
  const names = useRef(new Map<string, HTMLElement>());
  const latest = useRef({ scene, labels, onPick });
  const [state, setState] = useState<"waiting" | "ready" | "flat">("waiting");
  const [life, setLife] = useState(0);

  useLayoutEffect(() => {
    latest.current = { scene, labels, onPick };
    engineRef.current?.set(scene);
  });

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    let gone = false;
    const undo: Array<() => void> = [];

    const place = (side: Map<string, Spot>, top: Map<string, Spot>) => {
      const all = latest.current.labels;
      const beside = all.filter((item) => item.at === "side" && side.has(item.id));
      const room = (box.clientHeight - 36) / Math.max(1, beside.length - 1);
      // Too low for two lines each: the time moves behind the name.
      box.toggleAttribute("data-tight", room < TWO_LINES);
      const high = spaceOut(
        beside.map((item) => side.get(item.id)?.y ?? 0),
        Math.min(44, room),
        18,
        box.clientHeight - 18,
      );
      beside.forEach((item, i) => {
        const node = names.current.get(item.id);
        const spot = side.get(item.id);
        if (node && spot)
          node.style.transform = `translate(${spot.x.toFixed(1)}px, ${high[i].toFixed(1)}px) translateY(-50%)`;
      });
      for (const item of all) {
        if (item.at === "side") continue;
        const node = names.current.get(item.id);
        const spot = top.get(item.id);
        if (!node || !spot) continue;
        // A name may be as wide as the way to the next tower in its row, then it wraps.
        let way = Infinity;
        for (const other of all) {
          const place = other.at === item.at && other !== item && top.get(other.id);
          if (place && Math.abs(place.y - spot.y) < SAME_ROW)
            way = Math.min(way, Math.abs(place.x - spot.x));
        }
        node.style.maxWidth = way < Infinity ? `${Math.max(40, way - 4).toFixed(0)}px` : "";
        const half = node.offsetWidth / 2;
        const x = Math.min(box.clientWidth - half, Math.max(half, spot.x));
        node.style.transform = `translate(${x.toFixed(1)}px, ${spot.y.toFixed(1)}px) translate(-50%, ${item.at === "top" ? "-100%" : "0"})`;
      }
    };

    const open = async () => {
      const { ClayEngine } = await import("./engine");
      if (gone) return;
      const calm = matchMedia("(prefers-reduced-motion: reduce)");
      const root = document.documentElement;
      const isDark = () => root.dataset.theme === "dark";
      const engine = new ClayEngine(
        canvas,
        {
          onDraw: place,
          onPick: latest.current.onPick && ((id) => latest.current.onPick?.(id)),
          onLost: () => {
            if (!gone) setState("flat");
          },
        },
        isDark(),
        calm.matches,
      );
      engineRef.current = engine;
      undo.push(() => {
        engineRef.current = null;
        engine.dispose();
      });
      engine.set(latest.current.scene);
      engine.resize(box.clientWidth, box.clientHeight);

      const sizes = new ResizeObserver(() => engine.resize(box.clientWidth, box.clientHeight));
      sizes.observe(box);
      const theme = new MutationObserver(() => engine.setTheme(isDark()));
      theme.observe(root, { attributeFilter: ["data-theme"] });
      const onCalm = () => engine.setStill(calm.matches);
      calm.addEventListener("change", onCalm);
      const back = () => {
        setState("waiting");
        setLife((n) => n + 1);
      };
      canvas.addEventListener("webglcontextrestored", back);
      undo.push(() => {
        sizes.disconnect();
        theme.disconnect();
        calm.removeEventListener("change", onCalm);
        canvas.removeEventListener("webglcontextrestored", back);
      });
      engine.start(fall && life === 0);
      setState("ready");
    };

    // The 3D code is only fetched when its picture is about to be seen.
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        // On a slow line the names come first, as the list; the picture takes over when it is here.
        const late = setTimeout(() => {
          if (!gone) setState((now) => (now === "waiting" ? "flat" : now));
        }, LATE_MS);
        undo.push(() => clearTimeout(late));
        open().catch(() => {
          if (!gone) setState("flat");
        });
      },
      { rootMargin: "240px" },
    );
    near.observe(box);
    undo.push(() => near.disconnect());
    return () => {
      gone = true;
      for (const end of undo) end();
    };
  }, [life, fall]);

  // The list has no picture to stand in, so the names leave their places.
  useLayoutEffect(() => {
    if (state === "flat") for (const node of names.current.values()) node.removeAttribute("style");
  }, [state]);

  const toneOf = (id: string) => {
    for (const tower of scene.towers) {
      if (tower.id === id) return tower.tone ?? tower.blocks?.find((block) => block.tone)?.tone;
      const block = tower.blocks?.find((item) => item.id === id);
      if (block) return block.tone;
    }
  };

  return (
    <div ref={boxRef} className={cn(styles.stage, className)} data-state={state} style={style}>
      <div aria-hidden="true">
        <canvas ref={canvasRef} key={life} className={styles.canvas} />
      </div>
      {labels.length > 0 ? (
        <ul className={styles.labels} aria-label={label}>
          {labels.map((item) => {
            const tone = toneOf(item.id);
            return (
              <li
                key={item.id}
                ref={(node) => {
                  if (node) names.current.set(item.id, node);
                  else names.current.delete(item.id);
                }}
                data-at={item.at}
                data-block={item.id}
                data-on={item.on || undefined}
              >
                {state === "flat" && (
                  <span
                    className={styles.chip}
                    style={tone && { background: ARCH_TONES[tone] }}
                    aria-hidden="true"
                  />
                )}
                {item.href ? (
                  <Link
                    href={item.href}
                    aria-label={item.name}
                    aria-current={item.on ? "step" : undefined}
                  >
                    {item.content}
                  </Link>
                ) : onPick && !item.plain ? (
                  <button
                    type="button"
                    aria-label={item.name}
                    aria-pressed={Boolean(item.on)}
                    onClick={() => onPick(item.id)}
                  >
                    {item.content}
                  </button>
                ) : (
                  <span>{item.content}</span>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        label && <span className="sr-only">{label}</span>
      )}
    </div>
  );
}
