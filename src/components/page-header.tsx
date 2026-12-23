import { ChevronLeft } from "lucide-react";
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
        {eyebrow && <p className="text-[14px] wght-500 text-fg-muted">{eyebrow}</p>}
        <h1
          className={cn(
            "break-words text-[34px] leading-[1.1] wght-600 tracking-[-0.035em] text-fg sm:text-[44px]",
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

/**
 * The one back control for every sub page: a glass pill with a chevron and the parent's
 * name, 44px tall. Pages used to mix five shapes (small grey arrows, "← text", pills).
 */
export function BackLink({
  href,
  label,
  className,
}: {
  href: string;
  label: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "glass-card home-glass inline-flex min-h-11 max-w-full items-center gap-0.5 rounded-full! py-1 pr-4 pl-2 text-[15px] wght-600 text-accent transition-opacity hover:opacity-80",
        className,
      )}
    >
      <ChevronLeft size={18} className="shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{label}</span>
    </Link>
  );
}

const REVIEW_TABS = [
  { key: "review", href: "/dashboard/review", label: "복습" },
  { key: "quiz", href: "/dashboard/quiz", label: "내 문제" },
] as const;

/** 복습 메뉴 안의 두 화면(복습 · 내 문제)을 오가는 탭. */
export function ReviewSectionTabs({ current }: { current: "review" | "quiz" }) {
  return (
    <nav
      aria-label="복습 화면"
      className="glass-card home-glass mb-5 inline-flex gap-1 rounded-full p-1"
    >
      {REVIEW_TABS.map(({ key, href, label }) => {
        const active = key === current;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex min-h-10 items-center rounded-full px-4 text-[14px]",
              active ? "bg-fg wght-600 text-bg" : "wght-500 text-fg-muted hover:text-fg",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
