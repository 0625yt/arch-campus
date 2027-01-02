import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { decodeTimetableImage, detectTimetableGrid } from "@/lib/parsers/timetable-image-grid";
import type { TimetableOutputT } from "@/lib/schemas";
import { applyClockAxis, resolveTimeAxis } from "@/lib/timetable-axis";
import { snapSlotsToPixelGrid, weekdaysFromHeaders } from "@/lib/timetable-pixel-snap";

type Day = "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
interface Cell {
  name: string;
  day: Day;
  start: string;
  end: string;
  color: string;
}

const DAYS: Day[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const KO = ["월", "화", "수", "목", "금", "토", "일"];

function minutes(clock: string) {
  const [h, m] = clock.split(":").map(Number);
  return h * 60 + m;
}

/** Draws an Everytime-like phone screenshot: header row, hour rows, coloured cells. */
async function everytime(opts: {
  cells: Cell[];
  firstHour: number;
  rows: number;
  days?: number;
  dark?: boolean;
  rowHeight?: number;
  width?: number;
  extraCard?: boolean;
  pageBg?: string;
  halfLines?: boolean;
}) {
  const width = opts.width ?? 1206;
  const days = opts.days ?? 5;
  const rowH = opts.rowHeight ?? 141;
  const left = 30;
  const axisW = 60;
  const right = width - 30;
  const colW = (right - left - axisW) / days;
  const top = 420;
  const headerH = 57;
  const gridTop = top + headerH;
  const gridBottom = gridTop + rowH * opts.rows;
  const bg = opts.dark ? "#000000" : "#ffffff";
  const line = opts.dark ? "#2a2a2a" : "#e4e4e4";
  const ink = opts.dark ? "#eeeeee" : "#222222";
  const height = gridBottom + (opts.extraCard ? 700 : 300);
  const parts: string[] = [
    `<rect width="${width}" height="${height}" fill="${opts.pageBg ?? bg}"/>`,
  ];
  parts.push(
    `<rect x="${left}" y="${top}" width="${right - left}" height="${gridBottom - top}" fill="${bg}"/>`,
  );
  parts.push(`<text x="60" y="200" font-size="60" fill="${ink}">시간표 1</text>`);
  // header and outer border
  parts.push(
    `<rect x="${left}" y="${top}" width="${right - left}" height="${gridBottom - top}" fill="none" stroke="${line}" stroke-width="3"/>`,
  );
  parts.push(
    `<line x1="${left}" x2="${right}" y1="${gridTop}" y2="${gridTop}" stroke="${line}" stroke-width="3"/>`,
  );
  for (let d = 0; d <= days; d++) {
    const x = left + axisW + d * colW;
    parts.push(
      `<line x1="${x}" x2="${x}" y1="${top}" y2="${gridBottom}" stroke="${line}" stroke-width="3"/>`,
    );
    if (d < days)
      parts.push(
        `<text x="${x + colW / 2 - 14}" y="${top + 40}" font-size="30" fill="${ink}">${KO[d]}</text>`,
      );
  }
  for (let r = 0; r <= opts.rows; r++) {
    const y = gridTop + r * rowH;
    parts.push(
      `<line x1="${left}" x2="${right}" y1="${y}" y2="${y}" stroke="${line}" stroke-width="3"/>`,
    );
    if (opts.halfLines && r < opts.rows) {
      const h = y + rowH / 2;
      parts.push(
        `<line x1="${left + axisW}" x2="${right}" y1="${h}" y2="${h}" stroke="${line}" stroke-width="2" stroke-dasharray="6 6"/>`,
      );
    }
    if (r < opts.rows) {
      const label = ((opts.firstHour + r - 1) % 12) + 1;
      parts.push(
        `<text x="${left + 10}" y="${y + 34}" font-size="28" fill="${ink}">${label}</text>`,
      );
    }
  }
  for (const cell of opts.cells) {
    const d = DAYS.indexOf(cell.day);
    const x = left + axisW + d * colW + 2;
    const y0 = gridTop + ((minutes(cell.start) - opts.firstHour * 60) / 60) * rowH;
    const y1 = gridTop + ((minutes(cell.end) - opts.firstHour * 60) / 60) * rowH;
    parts.push(
      `<rect x="${x}" y="${y0}" width="${colW - 3}" height="${y1 - y0}" fill="${cell.color}"/>`,
    );
    parts.push(
      `<text x="${x + 8}" y="${y0 + 40}" font-size="34" font-weight="bold" fill="#ffffff">${cell.name}</text>`,
    );
    parts.push(`<text x="${x + 8}" y="${y0 + 80}" font-size="26" fill="#ffffff">Room 403</text>`);
  }
  if (opts.extraCard) {
    const y = gridBottom + 60;
    parts.push(
      `<rect x="${left}" y="${y}" width="${right - left}" height="300" rx="30" fill="none" stroke="${line}" stroke-width="3"/>`,
    );
    parts.push(
      `<text x="${left + 40}" y="${y + 90}" font-size="40" fill="${ink}">학점계산기 4.11</text>`,
    );
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${parts.join("")}</svg>`;
  return new Uint8Array(await sharp(Buffer.from(svg)).png().toBuffer());
}

function labelsFor(firstHour: number, rows: number) {
  return Array.from({ length: rows }, (_, r) => String(((firstHour + r - 1) % 12) + 1));
}

/** A model reply that got every time wrong (hour labels read as periods). */
function wrongModel(cells: Cell[], firstHour: number, rows: number, days = 5): TimetableOutputT {
  const byName = new Map<string, Cell[]>();
  for (const cell of cells) byName.set(cell.name, [...(byName.get(cell.name) ?? []), cell]);
  return {
    termYear: 2026,
    termLabel: null,
    rejected: false,
    rejectionReason: null,
    warnings: [],
    watermark: "저장 전에 원본 시간표와 대조해 주세요.",
    timeAxis: { kind: "period", labels: labelsFor(firstHour, rows), dayHeaders: KO.slice(0, days) },
    courses: [...byName].map(([name, list]) => ({
      name,
      professor: null,
      location: null,
      credits: null,
      confidence: 0.9,
      slots: list.map((cell) => {
        const startLabel = ((Math.floor(minutes(cell.start) / 60) - 1) % 12) + 1;
        const endLabel = ((Math.ceil(minutes(cell.end) / 60) - 2) % 12) + 1;
        return {
          weekday: cell.day,
          startTime: "",
          endTime: "",
          startPeriod: startLabel,
          endPeriod: endLabel,
          location: null,
        };
      }),
    })),
  };
}

async function readBack(bytes: Uint8Array, model: TimetableOutputT) {
  const axis = resolveTimeAxis(model.timeAxis?.labels, model.timeAxis?.kind);
  applyClockAxis(model, axis);
  const weekdays = weekdaysFromHeaders(model.timeAxis?.dayHeaders);
  const grid = detectTimetableGrid(
    await decodeTimetableImage(bytes),
    weekdays.length,
    axis.rowHours.length,
  );
  expect(grid).not.toBeNull();
  const report = snapSlotsToPixelGrid(model, grid!, axis, weekdays);
  expect(report).not.toBeNull();
  const got = model.courses
    .flatMap((c) => c.slots.map((s) => `${c.name} ${s.weekday} ${s.startTime}-${s.endTime}`))
    .sort();
  return { got, report: report! };
}

function expected(cells: Cell[]) {
  return cells.map((c) => `${c.name} ${c.day} ${c.start}-${c.end}`).sort();
}

// The screenshot from the 2027-01-02 report, re-drawn.
const REPORTED: Cell[] = [
  { name: "Glocal", day: "MON", start: "09:00", end: "12:00", color: "#e5897a" },
  { name: "AIoT", day: "TUE", start: "09:00", end: "12:00", color: "#e6c36f" },
  { name: "UX", day: "TUE", start: "14:00", end: "16:00", color: "#aec77a" },
  { name: "Chapel", day: "TUE", start: "16:00", end: "17:00", color: "#8fd3c4" },
  { name: "Thinking", day: "WED", start: "10:00", end: "13:00", color: "#86a6e6" },
  { name: "Religion", day: "WED", start: "14:00", end: "16:00", color: "#f0a971" },
  { name: "UX", day: "WED", start: "16:00", end: "17:00", color: "#aec77a" },
  { name: "Discrete", day: "THU", start: "14:00", end: "15:00", color: "#9b87e0" },
  { name: "Discrete", day: "FRI", start: "16:00", end: "18:00", color: "#9b87e0" },
];

describe("Everytime screenshot times from pixels", () => {
  it("reads the reported screenshot with every time right", async () => {
    const bytes = await everytime({ cells: REPORTED, firstHour: 9, rows: 9, extraCard: true });
    const { got, report } = await readBack(bytes, wrongModel(REPORTED, 9, 9));
    expect(got).toEqual(expected(REPORTED));
    expect(report.unreadBlocks).toEqual([]);
    expect(report.unmatchedCourses).toEqual([]);
  });

  it("keeps half hours and 75-minute classes", async () => {
    const cells: Cell[] = [
      { name: "A", day: "MON", start: "10:30", end: "11:45", color: "#e5897a" },
      { name: "A", day: "WED", start: "10:30", end: "11:45", color: "#e5897a" },
      { name: "B", day: "TUE", start: "13:30", end: "14:45", color: "#86a6e6" },
      { name: "C", day: "THU", start: "09:00", end: "10:15", color: "#aec77a" },
      { name: "D", day: "THU", start: "15:00", end: "17:50", color: "#f0a971" },
    ];
    const bytes = await everytime({ cells, firstHour: 9, rows: 10, rowHeight: 120 });
    const model = wrongModel(cells, 9, 10);
    const { got } = await readBack(bytes, model);
    expect(got).toEqual(expected(cells));
  });

  it("reads evening classes past 6 pm and a Saturday column", async () => {
    const cells: Cell[] = [
      { name: "Night", day: "MON", start: "18:00", end: "20:45", color: "#9b87e0" },
      { name: "Sat", day: "SAT", start: "10:00", end: "13:00", color: "#e6c36f" },
      { name: "Lab", day: "FRI", start: "19:00", end: "21:00", color: "#8fd3c4" },
    ];
    const bytes = await everytime({ cells, firstHour: 9, rows: 13, days: 6, rowHeight: 100 });
    const { got } = await readBack(bytes, wrongModel(cells, 9, 13, 6));
    expect(got).toEqual(expected(cells));
  });

  it("works in dark mode", async () => {
    const bytes = await everytime({ cells: REPORTED, firstHour: 9, rows: 9, dark: true });
    const { got } = await readBack(bytes, wrongModel(REPORTED, 9, 9));
    expect(got).toEqual(expected(REPORTED));
  });

  it("reports a cell the model did not read", async () => {
    const bytes = await everytime({ cells: REPORTED, firstHour: 9, rows: 9 });
    const model = wrongModel(
      REPORTED.filter((c) => c.name !== "Religion"),
      9,
      9,
    );
    const { report } = await readBack(bytes, model);
    expect(report.unreadBlocks).toEqual([{ weekday: "WED", startTime: "14:00", endTime: "16:00" }]);
  });

  it("works on a small, low-resolution screenshot", async () => {
    const big = await everytime({ cells: REPORTED, firstHour: 9, rows: 9 });
    const small = new Uint8Array(
      await sharp(big).resize({ width: 600 }).jpeg({ quality: 70 }).toBuffer(),
    );
    const { got } = await readBack(small, wrongModel(REPORTED, 9, 9));
    expect(got).toEqual(expected(REPORTED));
  });

  it("survives a grey page, dashed half-hour lines, blur and heavy JPEG", async () => {
    const big = await everytime({
      cells: REPORTED,
      firstHour: 9,
      rows: 9,
      pageBg: "#f4f4f6",
      halfLines: true,
      extraCard: true,
    });
    const soft = new Uint8Array(
      await sharp(big).blur(1.2).resize({ width: 420 }).jpeg({ quality: 55 }).toBuffer(),
    );
    const { got } = await readBack(soft, wrongModel(REPORTED, 9, 9));
    expect(got).toEqual(expected(REPORTED));
  });

  it("reads 24 random timetables at several sizes and themes", async () => {
    let seed = 20270102;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const palette = [
      "#e5897a",
      "#e6c36f",
      "#aec77a",
      "#8fd3c4",
      "#86a6e6",
      "#f0a971",
      "#9b87e0",
      "#f290c0",
    ];
    const failures: string[] = [];
    for (let t = 0; t < 24; t++) {
      const days = 5 + rand(2);
      const cells: Cell[] = [];
      for (let d = 0; d < days; d++) {
        let cursor = 9 * 60 + rand(4) * 30;
        const meetings = rand(3);
        for (let m = 0; m < meetings; m++) {
          const start = cursor + [0, 0, 30, 60, 15, 10][rand(6)];
          const length = [50, 75, 90, 120, 150, 180][rand(6)];
          if (start + length > 21 * 60) break;
          cells.push({
            name: `C${t}${d}${m}`,
            day: DAYS[d],
            start: `${String(Math.floor(start / 60)).padStart(2, "0")}:${String(start % 60).padStart(2, "0")}`,
            end: `${String(Math.floor((start + length) / 60)).padStart(2, "0")}:${String((start + length) % 60).padStart(2, "0")}`,
            color: palette[(d * 3 + m) % palette.length],
          });
          cursor = start + length + [0, 0, 10, 60][rand(4)];
        }
      }
      if (cells.length === 0) continue;
      const rows = 12;
      const big = await everytime({
        cells,
        firstHour: 9,
        rows,
        days,
        dark: t % 4 === 3,
        rowHeight: 110 + rand(60),
        pageBg: t % 3 === 0 ? "#f5f5f7" : undefined,
        halfLines: t % 5 === 0,
      });
      const width = [1206, 828, 640][t % 3];
      const bytes = new Uint8Array(
        await sharp(big).resize({ width }).jpeg({ quality: 80 }).toBuffer(),
      );
      const model = wrongModel(cells, 9, rows, days);
      let got: string[];
      try {
        ({ got } = await readBack(bytes, model));
      } catch {
        failures.push(`#${t}: grid not found (days ${days}, width ${width}, dark ${t % 4 === 3})`);
        continue;
      }
      const want = expected(cells);
      // A 50-minute class drawn at 640 px is about 50 px tall: allow nothing off.
      if (JSON.stringify(got) !== JSON.stringify(want))
        failures.push(
          `#${t}: ${want.filter((w) => !got.includes(w)).join(", ")} -> ${got.filter((g) => !want.includes(g)).join(", ")}`,
        );
    }
    expect(failures).toEqual([]);
  }, 60_000);

  it("reads the pastel portal fixture that has no vertical lines", async () => {
    const bytes = new Uint8Array(readFileSync("src/lib/eval/fixtures/timetable-synthetic.png"));
    const cells: Cell[] = [
      { name: "이산수학", day: "MON", start: "09:00", end: "10:15", color: "" },
      { name: "이산수학", day: "WED", start: "09:00", end: "10:15", color: "" },
      { name: "자료구조", day: "TUE", start: "10:30", end: "11:45", color: "" },
      { name: "자료구조", day: "THU", start: "10:30", end: "11:45", color: "" },
      { name: "대학영어", day: "FRI", start: "09:00", end: "10:50", color: "" },
      { name: "선형대수", day: "MON", start: "13:00", end: "14:15", color: "" },
      { name: "선형대수", day: "WED", start: "13:00", end: "14:15", color: "" },
      { name: "운영체제", day: "TUE", start: "15:00", end: "16:15", color: "" },
      { name: "운영체제", day: "THU", start: "15:00", end: "16:15", color: "" },
    ];
    const model = wrongModel(cells, 9, 10);
    // The model read whole hours only; the picture gives the minutes.
    model.courses.forEach((course) => {
      course.slots = course.slots.map((slot, i) => {
        const cell = cells.filter((c) => c.name === course.name)[i];
        const h = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:00`;
        return {
          ...slot,
          startPeriod: null,
          endPeriod: null,
          startTime: h(minutes(cell.start)),
          endTime: h(minutes(cell.end) + 59),
        };
      });
    });
    model.timeAxis = {
      kind: "clock",
      labels: [
        "9:00",
        "10:00",
        "11:00",
        "12:00",
        "13:00",
        "14:00",
        "15:00",
        "16:00",
        "17:00",
        "18:00",
      ],
      dayHeaders: ["월", "화", "수", "목", "금"],
    };
    const { got, report } = await readBack(bytes, model);
    expect(got).toEqual(expected(cells));
    expect(report.unreadBlocks).toEqual([]);
  });

  it("refuses to measure when the grid and the labels disagree by an hour", async () => {
    const bytes = await everytime({ cells: REPORTED, firstHour: 9, rows: 9 });
    const model = wrongModel(REPORTED, 9, 9);
    // The model read every class one hour later than the picture shows.
    model.timeAxis = { kind: "clock", labels: labelsFor(10, 9), dayHeaders: KO.slice(0, 5) };
    const axis = resolveTimeAxis(model.timeAxis.labels, "clock");
    applyClockAxis(model, axis);
    const grid = detectTimetableGrid(await decodeTimetableImage(bytes), 5, 9);
    expect(grid).not.toBeNull();
    expect(
      snapSlotsToPixelGrid(
        model,
        grid as NonNullable<typeof grid>,
        axis,
        weekdaysFromHeaders(KO.slice(0, 5)),
      ),
    ).toBeNull();
  });

  it("does not stretch a class over a same-coloured class right after it", async () => {
    const cells: Cell[] = [
      { name: "A", day: "MON", start: "09:00", end: "10:00", color: "#86a6e6" },
      { name: "B", day: "MON", start: "10:00", end: "11:00", color: "#86a6e6" },
      { name: "C", day: "TUE", start: "13:00", end: "15:00", color: "#e5897a" },
    ];
    const bytes = await everytime({ cells, firstHour: 9, rows: 9 });
    const { got } = await readBack(bytes, wrongModel(cells, 9, 9));
    expect(got).toContain("A MON 09:00-10:00");
    expect(got).toContain("B MON 10:00-11:00");
  });

  it("does not pair by order when a class's start was not read", async () => {
    const cells: Cell[] = [
      { name: "A", day: "MON", start: "09:00", end: "10:00", color: "#86a6e6" },
      { name: "B", day: "MON", start: "10:00", end: "11:00", color: "#e5897a" },
    ];
    const bytes = await everytime({ cells, firstHour: 9, rows: 9 });
    const model = wrongModel(cells, 9, 9);
    const a = model.courses.find((c) => c.name === "A");
    if (a)
      a.slots[0] = {
        ...a.slots[0],
        startPeriod: null,
        endPeriod: null,
        startTime: "",
        endTime: "",
      };
    const { got, report } = await readBack(bytes, model);
    expect(got).toContain("B MON 10:00-11:00");
    expect(got).not.toContain("A MON 10:00-11:00");
    expect(report.unmatchedCourses).toContain("A");
  });
});
