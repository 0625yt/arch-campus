import { cn } from "@/lib/utils";

/**
 * Busy mark for buttons and status lines: a thick rounded band that stretches and gathers as it
 * turns. Takes the colour of the text around it. Still when the student asks for less motion.
 */
export function SoftLoader({
  size = 16,
  label,
  className,
}: {
  size?: number;
  /** Announced by screen readers when no text next to the mark says what is happening. */
  label?: string;
  className?: string;
}) {
  const mark = (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={4.4}
      strokeLinecap="round"
      className={cn("soft-loader shrink-0", className)}
    >
      <circle cx="12" cy="12" r="9" opacity="0.18" />
      <circle className="soft-loader-band" cx="12" cy="12" r="9" pathLength={100} />
    </svg>
  );
  if (!label) return mark;
  return (
    <span role="status" aria-label={label} className="inline-flex">
      {mark}
    </span>
  );
}
