"use client";

import { useId } from "react";
import { ExamFigure } from "@/components/exam-figure";
import { CodeBlock, RichText } from "@/components/rich-text";
import type { PaperView } from "@/lib/data/quizzes";
import type { PaperTableT } from "@/lib/exam-paper/schema";
import { FORMAT_HINT } from "@/lib/exam-paper/view";
import { isImeComposing } from "@/lib/ime";
import { keyedItems } from "@/lib/keyed-items";

/** Paper header, part heading, group intro and figure above one sub-question. */
export function PaperQuestionHead({
  paper,
  showHeader,
  showGroup,
}: {
  paper: PaperView;
  /** The paper's title block, on its first question only. */
  showHeader: boolean;
  /** Part heading and group intro: shown on every sub-question so each step stands alone. */
  showGroup: boolean;
}) {
  const { header, group } = paper;
  return (
    <div className="mt-3">
      {showHeader && header && (
        <div className="mb-4 rounded-[16px] bg-[var(--color-apple-pearl)] px-4 py-3">
          <p className="text-[15px] wght-640 text-[var(--color-apple-ink)] break-keep">
            {header.title}
          </p>
          <p className="mt-1 text-[12.5px] leading-[1.55] text-[var(--color-apple-muted)] break-keep">
            {[
              header.scope,
              header.totalPoints && `${header.totalPoints}점`,
              header.minutes && `${header.minutes}분 목표`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {header.instructions && header.instructions.length > 0 && (
            <ul className="mt-2 space-y-1 text-[12.5px] leading-[1.55] text-[var(--color-apple-muted)] break-keep">
              {header.instructions.map((line) => (
                <li key={line}>· {line}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {showGroup && group.part && (
        <p className="mb-2 border-b border-[var(--color-apple-ink)] pb-1 text-[14px] wght-640 text-[var(--color-apple-ink)]">
          {group.part}
        </p>
      )}
      {showGroup && (
        <div className="text-[15px] leading-[1.6] text-[var(--color-apple-ink)] break-keep wrap-anywhere">
          <span className="mr-2 wght-680">{group.no}.</span>
          <span className="mr-2 text-[12px] text-[var(--color-apple-muted)]">{group.points}점</span>
          {group.focus === "weak" && (
            <span className="mr-2 rounded-full bg-[var(--color-apple-pearl)] px-2 py-0.5 text-[11px] wght-560 text-[var(--color-apple-ink)]">
              약점 보강
            </span>
          )}
          {group.intro && <RichText text={group.intro} />}
        </div>
      )}
      {showGroup && group.table && <PaperTable table={group.table} />}
      {showGroup && group.code && (
        <CodeBlock code={group.code.source} language={group.code.language} />
      )}
      {showGroup && group.figure && <ExamFigure figure={group.figure} />}
      {paper.figure && <ExamFigure figure={paper.figure} />}
      <div className="mt-3 text-[16px] leading-[1.6] wght-560 text-[var(--color-apple-ink)] break-keep wrap-anywhere sm:text-[17px]">
        {paper.label && <span className="mr-1.5 wght-640">{paper.label}</span>}
        <RichText text={paper.prompt} />
      </div>
    </div>
  );
}

const chip =
  "min-h-11 rounded-[14px] border px-4 py-2.5 text-[14px] leading-[1.45] transition-colors disabled:cursor-default";

/** Answer control for one paper format. Select and O/X are taps; the rest is one text line. */
export function PaperAnswerInput({
  paper,
  value,
  onChange,
  onEnter,
  disabled,
  correctAnswer,
  enterKeyHint,
}: {
  paper: PaperView;
  value: string;
  onChange: (next: string) => void;
  onEnter: (input: HTMLInputElement) => void;
  disabled: boolean;
  /** After grading: highlights the right option. */
  correctAnswer?: string;
  enterKeyHint: "done" | "go";
}) {
  const id = useId();
  if (paper.format === "select" || paper.format === "ox") {
    const options = paper.format === "ox" ? ["O", "X"] : (paper.options ?? []);
    // Native radios: one Tab stop for the group and arrow keys between options.
    return (
      <fieldset
        className={paper.format === "ox" ? "grid grid-cols-2 gap-2" : "grid gap-2 sm:grid-cols-2"}
      >
        <legend className="sr-only">{paper.prompt}</legend>
        {options.map((option) => {
          const selected = value === option;
          const isCorrect = correctAnswer !== undefined && correctAnswer === option;
          const isWrong = correctAnswer !== undefined && selected && !isCorrect;
          return (
            <label
              key={option}
              className={[
                chip,
                "cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--color-apple-action)]",
                paper.format === "ox" ? "text-center text-[18px] wght-640" : "text-left",
                disabled ? "cursor-default" : "",
                isCorrect
                  ? "border-[color:rgba(59,130,246,0.30)] bg-[color:rgba(59,130,246,0.10)]"
                  : isWrong
                    ? "border-[color:rgba(255,59,48,0.24)] bg-[var(--color-urgent-soft)]"
                    : selected
                      ? "border-[color:rgba(59,130,246,0.30)] bg-[color:rgba(59,130,246,0.07)]"
                      : "border-[var(--color-apple-hairline)] bg-[var(--color-bg)] hover:bg-[var(--color-apple-pearl)]",
              ].join(" ")}
            >
              <input
                type="radio"
                className="sr-only"
                name={`paper-${id}`}
                value={option}
                checked={selected}
                disabled={disabled}
                onChange={() => onChange(option)}
              />
              <RichText text={option} />
            </label>
          );
        })}
      </fieldset>
    );
  }

  const hint = paper.inputHint || FORMAT_HINT[paper.format];
  return (
    <div>
      <input
        type="text"
        value={value}
        disabled={disabled}
        aria-label={paper.prompt}
        aria-describedby={hint ? `${id}-hint` : undefined}
        // A text keyboard: answers need minus signs, fractions and "inf", which some
        // decimal keypads do not have.
        inputMode="text"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint={enterKeyHint}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || isImeComposing(e.nativeEvent)) return;
          e.preventDefault();
          onEnter(e.currentTarget);
        }}
        onChange={(e) => onChange(e.target.value.slice(0, 300))}
        placeholder={hint || "답을 적어요"}
        className="h-[52px] w-full rounded-[14px] border border-[var(--color-apple-hairline)] bg-[var(--color-bg)] px-4 font-mono text-[15px] text-[var(--color-apple-ink)] outline-none transition-colors placeholder:font-sans placeholder:text-[var(--color-apple-muted)]/60 focus:border-[var(--color-apple-action)] disabled:bg-[var(--color-apple-pearl)]"
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-2 text-[12px] text-[var(--color-apple-muted)]">
          입력 형식: {hint}
        </p>
      )}
    </div>
  );
}

/** Worked steps and the usual mistake, shown with a graded exam-paper answer. */
export function PaperSolution({ steps, trap }: { steps?: string[]; trap?: string }) {
  if (!steps?.length && !trap) return null;
  return (
    <div className="mt-2 space-y-2.5">
      {steps?.length ? (
        <ol className="space-y-1.5">
          {steps.map((step, index) => (
            <li
              // Steps are fixed once generated, so their position is a stable key.
              // biome-ignore lint/suspicious/noArrayIndexKey: steps never reorder
              key={index}
              className="flex gap-2.5 text-[13.5px] leading-[1.6] text-[var(--color-apple-ink)]"
            >
              <span
                aria-hidden="true"
                className="mt-[3px] flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-[var(--color-apple-action)]/12 text-[11px] wght-620 tabular-nums text-[var(--color-apple-action)]"
              >
                {index + 1}
              </span>
              <RichText text={step} className="min-w-0 break-words" />
            </li>
          ))}
        </ol>
      ) : null}
      {trap && (
        <div className="rounded-[12px] bg-[var(--color-urgent-soft)] px-3 py-2.5 text-[12.5px] leading-[1.55] text-[var(--color-apple-ink)]">
          <span className="wght-620 text-[var(--color-urgent-strong)]">자주 하는 실수 </span>
          <RichText text={trap} />
        </div>
      )}
    </div>
  );
}

/** A data table on the paper; cells may hold formulas. Scrolls sideways on a phone. */
function PaperTable({ table }: { table: PaperTableT }) {
  return (
    <figure className="my-3">
      {table.caption && (
        <figcaption className="mb-1.5 text-[12.5px] wght-560 text-[var(--color-apple-muted)]">
          {table.caption}
        </figcaption>
      )}
      <section
        aria-label={table.caption ?? "표"}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: The scroll area needs keyboard access.
        tabIndex={0}
        className="overflow-x-auto rounded-[12px] border border-[var(--color-apple-hairline)]"
      >
        <table className="w-full border-collapse text-left text-[14px] leading-[1.5]">
          <thead className="bg-[var(--color-apple-pearl)]">
            <tr>
              {keyedItems(table.header).map(({ key, item }) => (
                <th key={key} scope="col" className="min-w-16 px-3 py-2 align-top wght-600">
                  <RichText text={item} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {keyedItems(table.rows).map(({ key, item: row }) => (
              <tr key={key} className="border-t border-[var(--color-apple-hairline)]">
                {keyedItems(row).map(({ key: cellKey, item }) => (
                  <td key={cellKey} className="px-3 py-2 align-top tabular-nums">
                    <RichText text={item} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </figure>
  );
}
