/**
 * Measures a timetable screenshot (Everytime and similar grid apps) by its
 * pixels: the evenly spaced hour lines, the weekday columns and the coloured
 * class blocks inside each column. A vision model reads names and rooms well
 * but often misjudges where a block starts and ends; here the times come from
 * the block edges, so 10:30 stays 10:30.
 *
 * Everything in this file is pure except decodeTimetableImage (sharp).
 */

export interface RawImage {
  width: number;
  height: number;
  channels: number;
  data: Uint8Array;
}

export interface PixelBlock {
  /** Index of the day column, left to right, counted among day columns only. */
  column: number;
  top: number;
  bottom: number;
  color: [number, number, number];
}

export interface PixelGrid {
  /** y of each hour line, top to bottom (evenly spaced). */
  rowLines: number[];
  rowHeight: number;
  /** x boundaries of all detected columns (time-axis column included when present). */
  columnLines: number[];
  blocks: PixelBlock[];
}

const MAX_SIDE = 3200;

export async function decodeTimetableImage(bytes: Uint8Array): Promise<RawImage> {
  const { default: sharp } = await import("sharp");
  const image = sharp(bytes, { failOn: "none" }).rotate();
  const meta = await image.metadata();
  const longest = Math.max(meta.width ?? 0, meta.height ?? 0);
  const pipeline =
    longest > MAX_SIDE ? image.resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside" }) : image;
  const { data, info } = await pipeline
    .flatten({ background: "#ffffff" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, channels: info.channels, data };
}

type Kind = 0 | 1 | 2; // 0 other, 1 grid line, 2 block colour

function classify(img: RawImage, bgLum: number): Uint8Array {
  const { width, height, channels, data } = img;
  const kinds = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < width * height; i++, p += channels) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max - min;
    const lum = (r + g + b) / 3;
    let kind: Kind = 0;
    if (sat >= 38 && lum > 60) kind = 2;
    else if (sat < 20) {
      const diff = Math.abs(lum - bgLum);
      if (diff >= 6 && diff <= 70) kind = 1;
    }
    kinds[i] = kind;
  }
  return kinds;
}

/**
 * The grid's paper: the brightest neutral colour in a light screenshot, the
 * darkest in a dark one. A page background that is slightly grey (#f7f7f7)
 * must not make the white cells look like lines.
 */
function backgroundLum(img: RawImage): number {
  const histogram = new Array<number>(256).fill(0);
  let total = 0;
  const step = Math.max(1, Math.floor((img.width * img.height) / 60_000));
  for (let i = 0; i < img.width * img.height; i += step) {
    const p = i * img.channels;
    const r = img.data[p];
    const g = img.data[p + 1];
    const b = img.data[p + 2];
    if (Math.max(r, g, b) - Math.min(r, g, b) >= 20) continue;
    histogram[Math.round((r + g + b) / 3)]++;
    total++;
  }
  if (total === 0) return 255;
  let mode = 255;
  for (let v = 0; v < 256; v++) if (histogram[v] > histogram[mode]) mode = v;
  let seen = 0;
  if (mode >= 128) {
    for (let v = 255; v >= 0; v--) {
      seen += histogram[v];
      if (seen >= total * 0.02) return v;
    }
  } else {
    for (let v = 0; v < 256; v++) {
      seen += histogram[v];
      if (seen >= total * 0.02) return v;
    }
  }
  return mode;
}

/** Left and right end of the hour lines (median over the lines). */
function hourLineSpan(kinds: Uint8Array, width: number, rows: number[]): [number, number] | null {
  const lefts: number[] = [];
  const rights: number[] = [];
  for (const line of rows) {
    const y = Math.round(line);
    let bestStart = -1;
    let bestLen = 0;
    let start = -1;
    let gap = 0;
    for (let x = 0; x <= width; x++) {
      const on =
        x < width &&
        (kinds[y * width + x] === 1 ||
          kinds[(y + 1) * width + x] === 1 ||
          kinds[(y - 1) * width + x] === 1);
      if (on) {
        if (start < 0) start = x;
        gap = 0;
      } else if (start >= 0) {
        gap++;
        if (gap > 3 || x === width) {
          const len = x - gap - start + 1;
          if (len > bestLen) {
            bestLen = len;
            bestStart = start;
          }
          start = -1;
          gap = 0;
        }
      }
    }
    if (bestLen >= width * 0.4) {
      lefts.push(bestStart);
      rights.push(bestStart + bestLen);
    }
  }
  if (lefts.length < 2) return null;
  const median = (v: number[]) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)];
  return [median(lefts), median(rights)];
}

function colLineShare(kinds: Uint8Array, width: number, x: number, top: number, bottom: number) {
  let line = 0;
  let open = 0;
  for (let y = top; y < bottom; y++) {
    const k = kinds[y * width + x];
    if (k === 2) continue;
    open++;
    if (k === 1) line++;
  }
  return open > 0 ? line / open : 0;
}

/** Group consecutive indices into line centres. */
function centres(flags: boolean[]): number[] {
  const out: number[] = [];
  let start = -1;
  for (let i = 0; i <= flags.length; i++) {
    if (i < flags.length && flags[i]) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      if (i - start <= 6) out.push((start + i - 1) / 2);
      start = -1;
    }
  }
  return out;
}

/**
 * Longest run of candidates that are evenly spaced (within tolerance),
 * allowing a missing line where a block hides it.
 */
export function evenProgression(
  candidates: number[],
  minSpacing: number,
  maxSpacing: number,
  minCount: number,
): number[] | null {
  let best: number[] | null = null;
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const spacing = candidates[j] - candidates[i];
      if (spacing < minSpacing) continue;
      if (spacing > maxSpacing) break;
      const tol = Math.max(2.5, spacing * 0.04);
      const seq = [candidates[i]];
      let expected = candidates[i] + spacing;
      let misses = 0;
      let k = j;
      while (k < candidates.length) {
        const hit = candidates.find((c) => Math.abs(c - expected) <= tol);
        if (hit != null) {
          seq.push(hit);
          misses = 0;
          expected = hit + spacing;
          k = candidates.indexOf(hit) + 1;
        } else {
          misses += 1;
          if (misses > 3) break;
          seq.push(expected);
          expected += spacing;
        }
      }
      while (seq.length > 1 && !candidates.some((c) => Math.abs(c - seq[seq.length - 1]) <= tol))
        seq.pop();
      const real = seq.filter((y) => candidates.some((c) => Math.abs(c - y) <= tol)).length;
      const bestReal = best
        ? best.filter((y) => candidates.some((c) => Math.abs(c - y) <= tol)).length
        : 0;
      // A run padded with guessed lines is not a grid.
      if (real < seq.length * 0.75) continue;
      if (
        real >= minCount &&
        (!best || real > bestReal || (real === bestReal && spacing > best[1] - best[0]))
      )
        best = seq;
    }
  }
  return best;
}

/**
 * Some apps draw a faint dashed line every half hour. When every other line of
 * the progression is clearly weaker, keep only the strong (hour) lines.
 */
function keepHourLines(lines: number[], candidates: number[], share: number[]): number[] {
  const strength = (y: number) => {
    if (!candidates.some((c) => Math.abs(c - y) <= 1.5)) return null;
    let best = 0;
    for (let d = -2; d <= 2; d++) best = Math.max(best, share[Math.round(y) + d] ?? 0);
    return best;
  };
  const mean = (parity: number) => {
    const values = lines
      .filter((_, i) => i % 2 === parity)
      .map(strength)
      .filter((v): v is number => v != null);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
  };
  const even = mean(0);
  const odd = mean(1);
  if (Math.min(even, odd) >= Math.max(even, odd) * 0.8) return lines;
  const parity = even >= odd ? 0 : 1;
  return lines.filter((_, i) => i % 2 === parity);
}

/**
 * Classes can cover every day column for a couple of hours, hiding those hour
 * lines everywhere but the narrow time axis. Walk outward from the found run
 * with its spacing and keep going while real lines keep turning up.
 */
function extendProgression(lines: number[], candidates: number[], limit: number): number[] {
  if (lines.length < 2) return lines;
  const step = (lines[lines.length - 1] - lines[0]) / (lines.length - 1);
  const tol = Math.max(2.5, step * 0.04);
  const out = [...lines];
  for (const dir of [-1, 1] as const) {
    const pending: number[] = [];
    let y = dir < 0 ? out[0] : out[out.length - 1];
    while (pending.length <= 3) {
      y += dir * step;
      if (y < -tol || y > limit + tol) break;
      const hit = candidates.find((c) => Math.abs(c - y) <= tol);
      if (hit == null) {
        pending.push(y);
        continue;
      }
      y = hit;
      const add = [...pending, hit];
      if (dir < 0) out.unshift(...add.reverse());
      else out.push(...add);
      pending.length = 0;
    }
  }
  return out;
}

function colorDistance(a: readonly number[], b: readonly number[]): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
}

export function detectTimetableGrid(
  img: RawImage,
  dayCount: number,
  /** Number of labelled hour rows, when known: a blurred bottom border is added back. */
  expectedRows?: number,
): PixelGrid | null {
  const { width, height } = img;
  if (width < 200 || height < 200 || dayCount < 1 || dayCount > 7) return null;
  const paper = backgroundLum(img);
  const kinds = classify(img, paper);

  // 1) Horizontal hour lines.
  const rowFlags: boolean[] = [];
  const rowShare: number[] = [];
  for (let y = 0; y < height; y++) {
    let line = 0;
    let block = 0;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const k = kinds[row + x];
      if (k === 1) line++;
      else if (k === 2) block++;
    }
    const open = width - block;
    const share = open > 0 ? line / open : 0;
    rowShare.push(share);
    rowFlags.push(line >= width * 0.05 && share >= 0.45);
  }
  const rowCandidates = centres(rowFlags);
  const found = evenProgression(rowCandidates, 16, height / 4, 4);
  if (!found) return null;
  const rows = extendProgression(
    keepHourLines(found, rowCandidates, rowShare),
    rowCandidates,
    height,
  );
  if (rows.length < 4) return null;
  if (expectedRows && rows.length - 1 < expectedRows && rows.length - 1 >= expectedRows - 2) {
    const step = (rows[rows.length - 1] - rows[0]) / (rows.length - 1);
    while (rows.length - 1 < expectedRows && rows[rows.length - 1] + step <= height)
      rows.push(rows[rows.length - 1] + step);
  }
  const rowHeight = (rows[rows.length - 1] - rows[0]) / (rows.length - 1);
  const top = Math.round(rows[0]);
  const bottom = Math.round(rows[rows.length - 1]);

  // 2) Vertical column lines inside the hour rows.
  const colFlags: boolean[] = [];
  const span = bottom - top;
  for (let x = 0; x < width; x++) {
    let line = 0;
    let block = 0;
    for (let y = top; y < bottom; y++) {
      const k = kinds[y * width + x];
      if (k === 1) line++;
      else if (k === 2) block++;
    }
    const open = span - block;
    colFlags.push(line >= span * 0.2 && open > 0 && line / open >= 0.45);
  }
  const cols = evenProgression(
    centres(colFlags),
    30,
    width / Math.max(1, dayCount - 1) + 4,
    Math.min(dayCount, 3),
  );
  // Without vertical lines (many portal and hand-made grids), split the
  // stretch the hour lines cover into equal day columns.
  const fallback = cols && cols.length >= 2 ? null : hourLineSpan(kinds, width, rows);
  if (!cols && !fallback) return null;
  let columnLines =
    cols && cols.length >= 2
      ? cols
      : Array.from(
          { length: dayCount + 1 },
          (_, i) =>
            (fallback as [number, number])[0] +
            (((fallback as [number, number])[1] - (fallback as [number, number])[0]) * i) /
              dayCount,
        );
  // Day columns are the last `dayCount` intervals; the time axis sits on the left.
  if (columnLines.length - 1 > dayCount)
    columnLines = columnLines.slice(columnLines.length - 1 - dayCount);
  if (columnLines.length - 1 < dayCount) {
    // An outer border can be missing, lighter or rounded: extend evenly,
    // preferring the side where a faint line is actually found.
    const all = centres(colFlags.map((_, x) => colLineShare(kinds, width, x, top, bottom) >= 0.25));
    const step = (columnLines[columnLines.length - 1] - columnLines[0]) / (columnLines.length - 1);
    const near = (x: number) => all.some((c) => Math.abs(c - x) <= Math.max(4, step * 0.08));
    while (columnLines.length - 1 < dayCount) {
      const right = columnLines[columnLines.length - 1] + step;
      const left = columnLines[0] - step;
      const rightFits = right <= width + 2;
      const leftFits = left >= -2;
      if (rightFits && (near(right) || !(leftFits && near(left))))
        columnLines = [...columnLines, right];
      else if (leftFits) columnLines = [left, ...columnLines];
      else return null;
    }
  }

  // 3) Coloured blocks per day column, by scanning rows of the column interior.
  const blocks: PixelBlock[] = [];
  const limit = Math.min(height, Math.round(bottom + rowHeight * 0.1));
  const first = Math.max(0, top - 2);
  for (let c = 0; c < dayCount; c++) {
    const x0 = Math.round(columnLines[c]) + 3;
    const x1 = Math.round(columnLines[c + 1]) - 3;
    if (x1 - x0 < 8) continue;
    const samples = columnRows(img, paper, x0, x1, first, limit);
    for (const run of segmentRuns(samples, rowHeight)) {
      blocks.push({
        column: c,
        top: first + run.top,
        bottom: first + run.bottom,
        color: run.color,
      });
    }
  }
  return { rowLines: rows, rowHeight, columnLines, blocks };
}

interface RowSample {
  /** Share of the column width covered by block colour. */
  frac: number;
  color: [number, number, number];
}

function columnRows(
  img: RawImage,
  paper: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
): RowSample[] {
  const { width, channels, data } = img;
  const out: RowSample[] = [];
  // A cell is any tint that is not the paper: strong Everytime colours and the
  // pale pastels of portal timetables alike.
  const isFill = (p: number) => {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    const lum = (r + g + b) / 3;
    if (sat >= 38 && lum > 60) return true;
    return (
      Math.abs(r - paper) + Math.abs(g - paper) + Math.abs(b - paper) >= 30 &&
      Math.abs(lum - paper) < 90
    );
  };
  for (let y = y0; y < y1; y++) {
    const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
    let blockPixels = 0;
    // White or dark text blends into the cell colour and washes it out; the
    // most saturated pixels of the row are the cell's own colour.
    let maxSat = 0;
    for (let x = x0; x < x1; x++) {
      const p = (y * width + x) * channels;
      if (!isFill(p)) continue;
      blockPixels++;
      const sat =
        Math.max(data[p], data[p + 1], data[p + 2]) - Math.min(data[p], data[p + 1], data[p + 2]);
      if (sat > maxSat) maxSat = sat;
    }
    for (let x = x0; x < x1; x++) {
      const p = (y * width + x) * channels;
      if (!isFill(p)) continue;
      const sat =
        Math.max(data[p], data[p + 1], data[p + 2]) - Math.min(data[p], data[p + 1], data[p + 2]);
      if (sat < maxSat * 0.75) continue;
      const key = ((data[p] >> 4) << 8) | ((data[p + 1] >> 4) << 4) | (data[p + 2] >> 4);
      const bucket = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      bucket.n++;
      bucket.r += data[p];
      bucket.g += data[p + 1];
      bucket.b += data[p + 2];
      buckets.set(key, bucket);
    }
    let mode = { n: 0, r: 0, g: 0, b: 0 };
    for (const bucket of buckets.values()) if (bucket.n > mode.n) mode = bucket;
    out.push({
      frac: blockPixels / (x1 - x0),
      color: mode.n > 0 ? [mode.r / mode.n, mode.g / mode.n, mode.b / mode.n] : [0, 0, 0],
    });
  }
  return out;
}

interface Run {
  top: number;
  bottom: number;
  color: [number, number, number];
}

/**
 * Split a column into same-coloured runs, then move each edge to where the
 * blurred transition is half way, so a soft or resized screenshot still gives
 * the exact minute.
 */
export function segmentRuns(rows: RowSample[], rowHeight: number): Run[] {
  const solid = 0.35;
  // Inside a block a line of white text can hide most of the colour; a row
  // that still shows the same colour keeps the block going.
  const faint = 0.08;
  // A colour change must last a few rows: a line of white text inside a
  // block shifts the row colour for a moment, a new block keeps it.
  const settle = Math.max(3, Math.round(rowHeight * 0.12));
  const runs: Run[] = [];
  let y = 0;
  while (y < rows.length) {
    if (rows[y].frac < solid) {
      y++;
      continue;
    }
    const top = y;
    const sum = [0, 0, 0];
    let n = 0;
    let ref: [number, number, number] = rows[y].color;
    let pending = -1;
    for (; y < rows.length; y++) {
      const row = rows[y];
      if (row.frac >= faint && colorDistance(ref, row.color) <= 45) {
        pending = -1;
        if (row.frac >= solid) {
          n++;
          sum[0] += row.color[0];
          sum[1] += row.color[1];
          sum[2] += row.color[2];
          ref = [sum[0] / n, sum[1] / n, sum[2] / n];
        }
        continue;
      }
      if (pending < 0) pending = y;
      if (y - pending + 1 >= settle) break;
    }
    const end = pending >= 0 ? pending : rows.length;
    if (n > 0)
      runs.push({ top, bottom: end, color: ref.map(Math.round) as [number, number, number] });
    y = Math.max(end, top + 1);
  }

  // Drop slivers (a title line read as its own colour) before fixing edges,
  // so the real block can grow back over them.
  const minimum = rowHeight * 0.25;
  for (let i = runs.length - 1; i >= 0; i--)
    if (runs[i].bottom - runs[i].top < minimum) runs.splice(i, 1);

  // One cell split by a thick line of title text: same colour on both sides
  // and the colour never really left in between.
  for (let i = runs.length - 1; i >= 1; i--) {
    const a = runs[i - 1];
    const b = runs[i];
    const gap = rows.slice(a.bottom, b.top);
    const tinted =
      gap.length <= 1 || gap.reduce((sum, row) => sum + row.frac, 0) / gap.length >= faint;
    if (b.top - a.bottom <= rowHeight * 0.6 && colorDistance(a.color, b.color) <= 30 && tinted) {
      a.bottom = b.bottom;
      runs.splice(i, 1);
    }
  }

  // Boundary between two neighbouring runs (touching, or a few blurred rows
  // apart): the first row whose colour is nearer the lower run.
  const reach = Math.max(6, Math.round(rowHeight * 0.6));
  for (let i = 1; i < runs.length; i++) {
    const a = runs[i - 1];
    const b = runs[i];
    if (b.top - a.bottom > reach) continue;
    if (b.top - a.bottom > 2 && rows.slice(a.bottom, b.top).some((row) => row.frac < faint))
      continue;
    let edge = b.top;
    for (let y = Math.max(a.top + 1, a.bottom - 5); y <= Math.min(b.bottom - 1, b.top + 5); y++) {
      if (rows[y].frac < faint) continue;
      if (colorDistance(rows[y].color, b.color) < colorDistance(rows[y].color, a.color)) {
        edge = y;
        break;
      }
    }
    a.bottom = edge;
    b.top = edge;
  }
  // Free edges: a block's first rows often hold its bold title, so extend
  // through rows that still show its colour, then through the blurred rim.
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    const prevBottom = i > 0 ? runs[i - 1].bottom : 0;
    const nextTop = i + 1 < runs.length ? runs[i + 1].top : rows.length;
    const median = medianFrac(rows, run);
    const keeps = (row: RowSample) =>
      (row.frac >= faint && colorDistance(row.color, run.color) <= 45) || row.frac >= median / 2;
    let top = run.top;
    while (top - 1 >= prevBottom && top > run.top - reach && keeps(rows[top - 1])) top--;
    let bottom = run.bottom;
    while (bottom < nextTop && bottom < run.bottom + reach && keeps(rows[bottom])) bottom++;
    run.top = top;
    run.bottom = bottom;
  }
  return runs.filter((run) => run.bottom - run.top >= rowHeight * 0.25);
}

function medianFrac(rows: RowSample[], run: Run): number {
  const values = rows
    .slice(run.top, run.bottom)
    .map((row) => row.frac)
    .sort((x, y) => x - y);
  return values[Math.floor(values.length / 2)] ?? 1;
}

/** Minutes after the first hour line, rounded to 5 minutes. */
export function blockMinutes(grid: PixelGrid, block: PixelBlock): { start: number; end: number } {
  const toMinutes = (y: number) =>
    Math.round((((y - grid.rowLines[0]) / grid.rowHeight) * 60) / 5) * 5;
  return { start: toMinutes(block.top), end: toMinutes(block.bottom) };
}
