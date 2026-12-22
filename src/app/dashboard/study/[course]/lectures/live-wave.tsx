"use client";

import { useEffect, useRef } from "react";

const BAR = 3;
const GAP = 3;

/** Sound scrolling in from the right while recording, drawn straight to a canvas. */
export function LiveWave({
  getPeaks,
  getLevel,
  intervalMs,
  active,
}: {
  getPeaks: () => readonly number[];
  getLevel: () => number;
  intervalMs: number;
  active: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let frame = 0;
    let count = -1;
    let changedAt = 0;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const draw = () => {
      const ratio = window.devicePixelRatio || 1;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== Math.round(width * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const peaks = getPeaks();
      if (peaks.length !== count) {
        count = peaks.length;
        changedAt = performance.now();
      }
      const slide = active && !calm ? Math.min(1, (performance.now() - changedAt) / intervalMs) : 0;
      const step = BAR + GAP;
      const slots = Math.ceil(width / step) + 1;
      for (let i = 0; i < slots; i += 1) {
        const value = i === 0 ? (active ? getLevel() : 0) : (peaks[peaks.length - i] ?? 0);
        const size = Math.max(BAR, Math.min(1, value * 1.2) * height);
        const x = width - (i + slide) * step;
        ctx.globalAlpha = peaks.length >= i ? Math.max(0.15, 1 - i / slots) : 0.15;
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.roundRect(x, (height - size) / 2, BAR, size, BAR / 2);
        ctx.fill();
      }
      if (active) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [active, getLevel, getPeaks, intervalMs]);
  return <canvas ref={ref} aria-hidden className="block h-24 w-full sm:h-28" />;
}
