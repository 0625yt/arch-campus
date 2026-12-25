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

/** Where the user is in a flow: one stone per step, coloured up to the current one. */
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
          className={styles.step}
          data-state={step.state}
          style={toneStyle(step.tone)}
          aria-current={step.state === "now" ? "step" : undefined}
        >
          {step.label}
          <span className="sr-only">
            {step.state === "done" ? ", 끝남" : step.state === "now" ? ", 지금 단계" : ""}
          </span>
          {step.sub && <span className={styles.sub}>{step.sub}</span>}
        </li>
      ))}
    </ol>
  );
}
