"use client";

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

export interface ClayLabel {
  /** The block it stands beside, or the tower it stands above (below, for a sculpture). */
  id: string;
  at: "side" | "top" | "below";
  content: ReactNode;
  on?: boolean;
  /** Read out instead of the content. */
  name?: string;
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
  poster,
  fall = true,
  label,
  className,
  style,
}: {
  scene: ClayScene;
  labels?: ClayLabel[];
  onPick?: (id: string) => void;
  /** Stands in for the picture until the 3D code is here; drawn for the same box. */
  poster?: ReactNode;
  /** Let the blocks fall in. Off when a poster already shows them in place. */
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

  // biome-ignore lint/correctness/useExhaustiveDependencies: `life` builds the picture again after the graphics card dropped it
  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    let gone = false;
    const undo: Array<() => void> = [];

    const place = (side: Map<string, Spot>, top: Map<string, Spot>) => {
      const all = latest.current.labels;
      const beside = all.filter((item) => item.at === "side" && side.has(item.id));
      const high = spaceOut(
        beside.map((item) => side.get(item.id)?.y ?? 0),
        Math.min(44, (box.clientHeight - 36) / Math.max(1, beside.length - 1)),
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

  const toneOf = (id: string) => {
    for (const tower of scene.towers) {
      if (tower.id === id) return tower.tone ?? tower.blocks?.find((block) => block.tone)?.tone;
      const block = tower.blocks?.find((item) => item.id === id);
      if (block) return block.tone;
    }
  };

  return (
    <div ref={boxRef} className={cn(styles.stage, className)} data-state={state} style={style}>
      {poster && <div className={styles.poster}>{poster}</div>}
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
                {onPick && !item.plain ? (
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
        <span className="sr-only">{label}</span>
      )}
    </div>
  );
}
