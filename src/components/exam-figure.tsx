"use client";

import { type ReactElement, useId } from "react";
import type { ExamFigureT, GraphFigureT, TreeFigureT } from "@/lib/exam-paper/schema";

/**
 * Draws exam graphs and trees from figure data, so the picture always matches the data the
 * server grades against. Pure SVG: same output on phone, iPad, desktop and the PC app.
 */

const W = 360;
const PAD = 26;
const R = 13;

interface Point {
  x: number;
  y: number;
}

function graphLayout(graph: GraphFigureT): { height: number; at: Map<string, Point> } {
  const placed = graph.nodes.every((n) => n.x !== undefined && n.y !== undefined);
  const height = 220;
  const at = new Map<string, Point>();
  graph.nodes.forEach((node, index) => {
    if (placed) {
      at.set(node.id, {
        x: PAD + (node.x! / 100) * (W - 2 * PAD),
        y: PAD + (node.y! / 100) * (height - 2 * PAD),
      });
      return;
    }
    const angle = (2 * Math.PI * index) / graph.nodes.length - Math.PI / 2;
    at.set(node.id, {
      x: W / 2 + Math.cos(angle) * (height / 2 - PAD),
      y: height / 2 + Math.sin(angle) * (height / 2 - PAD),
    });
  });
  return { height, at };
}

function treeLayout(tree: TreeFigureT): {
  height: number;
  at: Map<string, Point>;
  edges: [string, string][];
} {
  // x from in-order position, y from depth: the textbook drawing of a binary tree.
  const slots: { id: string; depth: number }[] = [];
  const edges: [string, string][] = [];
  const walk = (id: string, depth: number) => {
    const kids = tree.children[id] ?? [];
    const left = tree.binary ? kids[0] : kids.slice(0, Math.ceil(kids.length / 2));
    const right = tree.binary ? kids.slice(1) : kids.slice(Math.ceil(kids.length / 2));
    for (const kid of Array.isArray(left) ? left : [left]) {
      if (!kid) continue;
      edges.push([id, kid]);
      walk(kid, depth + 1);
    }
    slots.push({ id, depth });
    for (const kid of right) {
      if (!kid) continue;
      edges.push([id, kid]);
      walk(kid, depth + 1);
    }
  };
  walk(tree.root, 0);
  const maxDepth = Math.max(...slots.map((s) => s.depth));
  const height = PAD * 2 + Math.max(1, maxDepth) * 52;
  const step = slots.length > 1 ? (W - 2 * PAD) / (slots.length - 1) : 0;
  const at = new Map<string, Point>();
  slots.forEach((slot, index) => {
    at.set(slot.id, {
      x: slots.length > 1 ? PAD + index * step : W / 2,
      y: PAD + slot.depth * 52,
    });
  });
  return { height, at, edges };
}

function shorten(a: Point, b: Point, by: number): [Point, Point] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const ux = dx / length;
  const uy = dy / length;
  return [
    { x: a.x + ux * by, y: a.y + uy * by },
    { x: b.x - ux * by, y: b.y - uy * by },
  ];
}

function describe(figure: ExamFigureT): string {
  if (figure.kind === "tree") {
    const pairs = Object.entries(figure.children)
      .map(([parent, kids]) => {
        const named = kids.map((k, i) =>
          k ? `${figure.binary ? (i === 0 ? "왼쪽 " : "오른쪽 ") : ""}${k}` : null,
        );
        return `${parent}의 자식 ${named.filter(Boolean).join(", ")}`;
      })
      .join(". ");
    return `루트가 ${figure.root}인 ${figure.binary ? "이진 " : ""}트리. ${pairs}.`;
  }
  const arrow = figure.directed ? "→" : "–";
  const edges = figure.edges
    .map((e) => `${e.from}${arrow}${e.to}${e.weight !== undefined ? `(${e.weight})` : ""}`)
    .join(", ");
  return `${figure.directed ? "방향" : "무방향"} 그래프. 정점 ${figure.nodes
    .map((n) => n.id)
    .join(", ")}. 연결선 ${edges}.`;
}

export function ExamFigure({ figure, className }: { figure: ExamFigureT; className?: string }) {
  const label = `${figure.caption ? `${figure.caption}: ` : ""}${describe(figure)}`;
  const isTree = figure.kind === "tree";
  let layout: { height: number; at: Map<string, Point> };
  let lines: { from: string; to: string; weight?: number }[];
  if (figure.kind === "tree") {
    const tree = treeLayout(figure);
    layout = tree;
    lines = tree.edges.map(([from, to]) => ({ from, to }));
  } else {
    layout = graphLayout(figure);
    lines = figure.edges;
  }
  const directed = figure.kind === "graph" && figure.directed;
  // One id per drawing: the same figure on two result cards must not share a marker.
  const markerId = `arrow-${useId().replace(/[^A-Za-z0-9_-]/gu, "")}`;

  return (
    <figure className={["my-3", className].filter(Boolean).join(" ")}>
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${W} ${layout.height}`}
        className="mx-auto block h-auto w-full max-w-[440px] text-[var(--color-apple-ink)]"
      >
        {directed && (
          <defs>
            <marker
              id={markerId}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M0 0L10 5L0 10z" fill="currentColor" />
            </marker>
          </defs>
        )}
        {lines.map((edge) => {
          const a = layout.at.get(edge.from)!;
          const b = layout.at.get(edge.to)!;
          const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          let nx = -(b.y - a.y) / length;
          let ny = (b.x - a.x) / length;
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          // a→b and b→a both drawn: bend each to its own left so the two arcs and their
          // weights separate. The normal flips with direction, so no outward flip here.
          const twoWay =
            directed && lines.some((other) => other.from === edge.to && other.to === edge.from);
          // Otherwise bend outward, away from the drawing centre.
          if (!twoWay && (mx - W / 2) * nx + (my - layout.height / 2) * ny < 0) {
            nx = -nx;
            ny = -ny;
          }
          // A straight edge that runs through another node would be misread: curve it.
          const throughNode = [...layout.at.entries()].some(
            ([id, point]) =>
              id !== edge.from && id !== edge.to && segmentDistance(point, a, b) < R + 4,
          );
          const bend = throughNode ? 44 : twoWay ? 26 : 0;
          const blocked = bend > 0;
          const offset = blocked ? bend / 2 + 14 : 10;
          // Keep the label inside the drawing even for an edge along its border.
          const weightAt = {
            x: clamp(mx + nx * offset, 10, W - 10),
            y: clamp(my + ny * offset, 9, layout.height - 9),
          };
          const marker = directed ? `url(#${markerId})` : undefined;
          let shape: ReactElement;
          if (blocked) {
            const control = { x: mx + nx * bend, y: my + ny * bend };
            const [p] = shorten(a, control, R);
            const [q] = shorten(b, control, R + (directed ? 1 : 0));
            shape = (
              <path
                d={`M${p.x} ${p.y} Q${control.x} ${control.y} ${q.x} ${q.y}`}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.4}
                markerEnd={marker}
              />
            );
          } else {
            const [p, q] = shorten(a, b, R + (directed ? 1 : 0));
            shape = (
              <line
                x1={p.x}
                y1={p.y}
                x2={q.x}
                y2={q.y}
                stroke="currentColor"
                strokeWidth={1.4}
                markerEnd={marker}
              />
            );
          }
          return (
            <g key={`${edge.from}-${edge.to}`}>
              {shape}
              {edge.weight !== undefined && (
                <text
                  x={weightAt.x}
                  y={weightAt.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={12}
                  fill="currentColor"
                  stroke="var(--color-bg)"
                  strokeWidth={4}
                  paintOrder="stroke"
                >
                  {edge.weight}
                </text>
              )}
            </g>
          );
        })}
        {[...layout.at.entries()].map(([id, point]) => (
          <g key={id}>
            <circle
              cx={point.x}
              cy={point.y}
              r={R}
              fill="var(--color-bg)"
              stroke="currentColor"
              strokeWidth={1.4}
            />
            <text
              x={point.x}
              y={point.y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={13}
              fontStyle={isTree ? "normal" : "italic"}
              fill="currentColor"
            >
              {id}
            </text>
          </g>
        ))}
      </svg>
      {figure.caption && (
        <figcaption className="mt-1 text-center text-[12px] text-[var(--color-apple-muted)]">
          {figure.caption}
        </figcaption>
      )}
    </figure>
  );
}

function segmentDistance(point: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(
    0,
    Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
  );
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
