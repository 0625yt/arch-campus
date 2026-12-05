"use client";

import { Check, ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { courseAccentRgb } from "@/lib/course-palette";

const colors = [
  ["장미", "#e0445e"],
  ["진홍", "#bb4140"],
  ["산호", "#dc6a51"],
  ["주황", "#cf7135"],
  ["살구", "#d88c65"],
  ["호박", "#bb8b37"],
  ["황금", "#ac9634"],
  ["올리브", "#7b912f"],
  ["초록", "#539262"],
  ["민트", "#50a389"],
  ["청록", "#328883"],
  ["바다", "#3990b1"],
  ["하늘", "#4188cd"],
  ["파랑", "#4f69c6"],
  ["남색", "#5d598c"],
  ["보라", "#8c60bb"],
  ["자주", "#a45c97"],
  ["먹색", "#364152"],
] as const;
const hexColor = /^#[0-9a-f]{6}$/i;

export function EventColorField({
  value,
  effectiveColor,
  course,
  updatesCourse = false,
  onChange,
}: {
  value: string;
  effectiveColor: string;
  course?: { name: string; color: string | null };
  updatesCourse?: boolean;
  onChange: (color: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [hexDraft, setHexDraft] = useState("");
  const panelId = useId();
  const selectedName = colors.find(([, color]) => color === value.toLowerCase())?.[0];
  const label =
    !value && course && !updatesCourse
      ? "과목 색상"
      : !value
        ? "자동"
        : (selectedName ?? value.toUpperCase());
  const autoRgb = course ? courseAccentRgb(course.name, course.color) : null;
  const autoColor = autoRgb
    ? `#${[autoRgb.r, autoRgb.g, autoRgb.b].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`
    : effectiveColor;
  return (
    <div className="border-t border-line">
      <button
        type="button"
        aria-label="일정 색상 선택"
        aria-description={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setHexDraft(value);
          setOpen((current) => !current);
        }}
        className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm text-fg hover:text-[var(--color-apple-action)]"
      >
        <span>{updatesCourse ? "과목 색상" : "색상"}</span>
        <span className="inline-flex items-center gap-2 text-xs text-fg-muted">
          <span
            aria-hidden
            className="h-4 w-4 rounded-[4px] border border-line"
            style={{ backgroundColor: value || autoColor }}
          />
          {label}
          <ChevronDown size={15} aria-hidden className={open ? "rotate-180" : ""} />
        </span>
      </button>
      {open && (
        <div id={panelId} className="space-y-2.5 pb-3">
          {updatesCourse && (
            <p className="text-xs text-fg-muted">시간표와 캘린더의 이 과목에 함께 적용돼요.</p>
          )}
          <div className="grid grid-cols-6 gap-x-1">
            {colors.map(([name, color]) => (
              <button
                type="button"
                key={color}
                aria-label={`${name} ${color}`}
                aria-pressed={value.toLowerCase() === color}
                title={name}
                onClick={() => {
                  onChange(color);
                  setHexDraft(color);
                  setOpen(false);
                }}
                className="flex min-h-11 min-w-0 items-center justify-center rounded-md hover:bg-surface-strong focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]"
              >
                <span
                  className="flex size-7 items-center justify-center rounded-[5px]"
                  style={{ backgroundColor: color }}
                >
                  {value.toLowerCase() === color && (
                    <Check size={15} className="text-white drop-shadow" aria-hidden />
                  )}
                </span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-label="자동 색상"
              aria-pressed={!value}
              onClick={() => {
                onChange("");
                setHexDraft("");
                setOpen(false);
              }}
              className="min-h-11 rounded-lg border border-line px-2.5 text-xs text-fg hover:bg-surface-strong"
            >
              자동
            </button>
            <input
              type="color"
              aria-label="색상 선택기"
              value={value || autoColor}
              onChange={(event) => {
                onChange(event.currentTarget.value);
                setHexDraft(event.currentTarget.value);
              }}
              className="h-11 w-11 cursor-pointer rounded-lg border border-line bg-white p-1"
            />
            <input
              type="text"
              aria-label="HEX 색상 코드"
              value={hexDraft}
              onChange={(event) => {
                const raw = event.currentTarget.value;
                const next = `#${raw.replace(/^#/, "")}`;
                setHexDraft(raw);
                if (!raw) onChange("");
                else if (hexColor.test(next)) onChange(next.toLowerCase());
              }}
              maxLength={7}
              pattern="#?[0-9a-fA-F]{6}"
              title="16진수 여섯 자리 색상 코드를 입력해 주세요."
              placeholder="#236A8C"
              spellCheck={false}
              className="min-h-11 w-[5.8rem] min-w-0 rounded-lg border border-line bg-white px-2 font-mono text-xs text-fg"
            />
          </div>
        </div>
      )}
    </div>
  );
}
