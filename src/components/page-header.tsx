import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * One title pattern for every dashboard index page: optional eyebrow, a
 * 32→44px heavy title (same scale as the landing), optional description and right-aligned actions.
 * Pages used to hand-roll six different sizes (29~52px, weights 620/700).
 */
export function PageHeader({
  title,
  eyebrow,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  eyebrow?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-x-4 gap-y-3", className)}>
      <div className="min-w-0">
        {eyebrow && <p className="text-[12.5px] wght-560 text-fg-muted">{eyebrow}</p>}
        <h1
          className={cn(
            "break-words text-[32px] leading-[1.08] wght-760 tracking-[-0.04em] text-fg sm:text-[44px]",
            eyebrow && "mt-1.5",
          )}
        >
          {title}
        </h1>
        {description && (
          <p className="mt-3 max-w-[600px] break-keep text-[15px] leading-relaxed text-fg-muted">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

const REVIEW_TABS = [
  { key: "review", href: "/dashboard/review", label: "오답 복습" },
  { key: "quiz", href: "/dashboard/quiz", label: "내 문제" },
] as const;

/** 복습 메뉴 안의 두 화면(오답 복습 · 내 문제)을 오가는 탭. */
export function ReviewSectionTabs({ current }: { current: "review" | "quiz" }) {
  return (
    <nav aria-label="복습 화면" className="mb-5 flex gap-1 border-b border-line">
      {REVIEW_TABS.map(({ key, href, label }) => {
        const active = key === current;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex min-h-11 items-center border-b-2 px-3 text-sm",
              active
                ? "border-accent wght-620 text-fg"
                : "border-transparent wght-500 text-fg-muted hover:text-fg",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
