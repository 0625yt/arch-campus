import { FileText, FileUp, PencilLine, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./step-rail.module.css";

export type StepState = "done" | "now" | "todo";
/** A study step with its own color; steps without one use the accent. */
export type StepTone = "add" | "summary" | "quiz" | "review";
export type RailStep = { label: string; state: StepState; sub?: string; tone?: StepTone };

const toneStyle = (tone?: StepTone) =>
  tone
    ? ({
        "--tone": `var(--color-step-${tone})`,
        "--tone-ink": `var(--color-step-${tone}-ink)`,
      } as React.CSSProperties)
    : undefined;

const TONE_ICONS = { add: FileUp, summary: FileText, quiz: PencilLine, review: RotateCcw };

function ToneIcon({ tone }: { tone: StepTone }) {
  const Icon = TONE_ICONS[tone];
  return <Icon size={16} strokeWidth={2.2} aria-hidden />;
}

const Check = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="3.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M5 12l5 5 9-10" />
  </svg>
);

/** Where the user is in a flow: done steps carry a check, the current one a pulsing dot. */
export function StepRail({
  steps,
  className,
  label = "진행 단계",
}: {
  steps: RailStep[];
  className?: string;
  label?: string;
}) {
  return (
    <ol
      aria-label={label}
      className={cn(styles.rail, className)}
      style={{ "--n": steps.length } as React.CSSProperties}
    >
      {steps.map((step) => (
        <li
          key={step.label}
          className={cn(
            styles.step,
            step.state === "done" && styles.done,
            step.state === "now" && styles.now,
            step.tone && styles.toned,
          )}
          style={toneStyle(step.tone)}
          aria-current={step.state === "now" ? "step" : undefined}
        >
          <span className={styles.dot}>
            {step.state === "done" ? (
              <Check />
            ) : step.tone ? (
              <ToneIcon tone={step.tone} />
            ) : step.state === "now" ? (
              <span className={styles.pulse} />
            ) : null}
          </span>
          <span className={styles.label}>
            {step.label}
            <span className="sr-only">
              {step.state === "done" ? ", 끝남" : step.state === "now" ? ", 지금 단계" : ""}
            </span>
          </span>
          {step.sub && <span className={styles.sub}>{step.sub}</span>}
        </li>
      ))}
    </ol>
  );
}

/** Thin bar version for list cards: four short bars with their labels underneath. */
export function StepBars({ steps, className }: { steps: RailStep[]; className?: string }) {
  const done = steps.filter((s) => s.state === "done").map((s) => s.label);
  return (
    <ol
      aria-label={done.length ? `${done.join(", ")} 끝` : "아직 시작 전"}
      className={cn(styles.mini, className)}
      style={{ "--n": steps.length } as React.CSSProperties}
    >
      {steps.map((step) => (
        <li
          key={step.label}
          className={cn(
            styles.miniStep,
            step.state === "done" && styles.done,
            step.state === "now" && styles.now,
            step.tone && styles.toned,
          )}
          style={toneStyle(step.tone)}
        >
          <span className={styles.miniBar} />
          <span className={styles.miniLabel}>{step.label}</span>
        </li>
      ))}
    </ol>
  );
}
