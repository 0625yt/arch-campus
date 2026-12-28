"use client";

import { ChevronDown, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CourseWeight } from "@/lib/data/course-weights";
import { type NeededScore, neededScore } from "@/lib/needed-score";
import styles from "./grades.module.css";

interface Row {
  id: number;
  name: string;
  weight: string;
  score: string;
}

interface Form {
  rows: Row[];
  target: string;
}

const PREFIX = "arch-needed-score:";
const MAX_ROWS = 10;

export function NeededScoreCalculator({
  courses,
  weights,
}: {
  courses: { id: string; name: string }[];
  weights: Record<string, CourseWeight[]>;
}) {
  const [picked, setPicked] = useState("");
  // The picked course can leave the list on a term switch.
  const course = courses.find((item) => item.id === picked) ?? courses[0];
  if (!course) return null;

  return (
    <section className={styles.sheet} aria-labelledby="needed-score-title">
      <div className={styles.sectionHead}>
        <h2 id="needed-score-title">기말 목표 점수 계산기</h2>
      </div>
      <label className={`${styles.field} ${styles.scoreCourse}`}>
        <span className={styles.fieldLabel}>과목</span>
        <select value={course.id} onChange={(event) => setPicked(event.target.value)}>
          {courses.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <ChevronDown size={16} aria-hidden />
      </label>
      <CourseForm key={course.id} courseId={course.id} prefill={weights[course.id]} />
    </section>
  );
}

function initialForm(prefill: CourseWeight[] | undefined): Form {
  const items = prefill?.length
    ? prefill.map((item) => ({ name: item.name.slice(0, 40), weight: String(item.weight) }))
    : ["출석", "과제", "중간고사", "기말고사"].map((name) => ({ name, weight: "" }));
  return { rows: items.map((item, id) => ({ ...item, id, score: "" })), target: "" };
}

function readForm(courseId: string): Form | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(PREFIX + courseId) ?? "null") as Form;
    const text = (v: unknown) => typeof v === "string";
    if (
      !value ||
      !text(value.target) ||
      !Array.isArray(value.rows) ||
      value.rows.length < 1 ||
      value.rows.length > MAX_ROWS ||
      !value.rows.every((row) => row && text(row.name) && text(row.weight) && text(row.score))
    ) {
      return null;
    }
    return { target: value.target, rows: value.rows.map((row, id) => ({ ...row, id })) };
  } catch {
    return null;
  }
}

function CourseForm({ courseId, prefill }: { courseId: string; prefill?: CourseWeight[] }) {
  const [form, setForm] = useState(() => initialForm(prefill));
  const nextId = useRef(MAX_ROWS);

  // Storage is read after mount so the server and first client render match.
  useEffect(() => {
    const saved = readForm(courseId);
    if (saved) setForm(saved);
  }, [courseId]);

  function update(next: Form) {
    setForm(next);
    try {
      window.localStorage.setItem(PREFIX + courseId, JSON.stringify(next));
    } catch {
      // Full or private mode.
    }
  }

  function reset() {
    try {
      window.localStorage.removeItem(PREFIX + courseId);
    } catch {
      // Blocked storage has nothing to clear.
    }
    setForm(initialForm(prefill));
  }

  function change(id: number, patch: Partial<Row>) {
    update({ ...form, rows: form.rows.map((row) => (row.id === id ? { ...row, ...patch } : row)) });
  }

  const result = neededScore(
    form.rows.map((row) => ({
      name: row.name,
      weight: toNumber(row.weight),
      score: toNumber(row.score),
    })),
    toNumber(form.target),
  );

  return (
    <>
      <ul className={styles.scoreRows}>
        {form.rows.map((row, index) => {
          const label = row.name.trim() || `${index + 1}번째 항목`;
          return (
            <li key={row.id}>
              <input
                className={styles.scoreName}
                aria-label={`${index + 1}번째 항목 이름`}
                value={row.name}
                maxLength={40}
                placeholder="항목 이름"
                onChange={(event) => change(row.id, { name: event.target.value })}
              />
              <label>
                <span>비중 %</span>
                <input
                  aria-label={`${label} 비중 %`}
                  inputMode="decimal"
                  value={row.weight}
                  maxLength={6}
                  onChange={(event) => change(row.id, { weight: event.target.value })}
                />
              </label>
              <label>
                <span>내 점수</span>
                <input
                  aria-label={`${label} 내 점수`}
                  inputMode="decimal"
                  value={row.score}
                  maxLength={6}
                  placeholder="아직"
                  onChange={(event) => change(row.id, { score: event.target.value })}
                />
              </label>
              <button
                type="button"
                aria-label={`${label} 삭제`}
                disabled={form.rows.length === 1}
                onClick={() =>
                  update({ ...form, rows: form.rows.filter((item) => item.id !== row.id) })
                }
              >
                <X size={18} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      <div className={styles.scoreActions}>
        <button
          type="button"
          className={styles.softButton}
          disabled={form.rows.length >= MAX_ROWS}
          onClick={() =>
            update({
              ...form,
              rows: [...form.rows, { id: nextId.current++, name: "", weight: "", score: "" }],
            })
          }
        >
          <Plus size={16} aria-hidden /> 항목 추가
        </button>
        <button type="button" onClick={reset}>
          처음부터 다시
        </button>
      </div>
      <label className={styles.scoreTarget}>
        <span>목표 총점 (100점 만점)</span>
        <input
          inputMode="decimal"
          value={form.target}
          maxLength={6}
          placeholder="90"
          onChange={(event) => update({ ...form, target: event.target.value })}
        />
      </label>
      <p className={styles.scoreResult} aria-live="polite">
        {resultText(result)}
      </p>
      <p className={styles.footnote}>
        상대평가 과목이 많으니 목표 총점은 직접 정해 주세요. 받게 될 등급을 예측하지는 않아요.
      </p>
    </>
  );
}

function toNumber(value: string): number | null {
  const text = value.trim();
  return text === "" ? null : Number(text);
}

function resultText(result: NeededScore): string {
  switch (result.kind) {
    case "needs-input":
      return {
        weights: "항목별 비중을 입력해 주세요.",
        "missing-weight": "점수를 적은 항목의 비중도 입력해 주세요.",
        target: "목표 총점을 입력해 주세요.",
        "out-of-range": "비중과 점수는 0에서 100 사이의 숫자로 입력해 주세요.",
      }[result.which];
    case "weights":
      return `비중을 모두 더하면 100%가 되어야 해요. 지금은 ${result.sum}%예요.`;
    case "final":
      return result.met
        ? `최종 ${result.total}점으로 목표를 이뤘어요`
        : `최종 ${result.total}점으로 목표에 못 미쳐요`;
    case "reached":
      return "이미 목표를 넘겼어요";
    case "impossible":
      return `남은 항목을 모두 만점 받아도 ${result.best}점이에요`;
    case "needed":
      return result.names.length === 1
        ? `${result.names[0] || "남은 항목"}에서 ${result.score}점 이상 받으면 돼요`
        : `남은 ${result.names.length}개 항목에서 각각 ${result.score}점 이상 받으면 돼요`;
  }
}
