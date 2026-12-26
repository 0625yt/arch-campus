import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One title for every dashboard page: a 28/34 title and, under it, one quiet line. */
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
    <header className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-3", className)}>
      <div className="min-w-0">
        <h1 className="break-words text-[28px] leading-[34px] font-bold tracking-[-0.03em] text-fg sm:text-[34px] sm:leading-[41px]">
          {title}
        </h1>
        {eyebrow && (
          <p className="mt-0.5 break-keep text-[14px] tracking-[-0.01em] text-sub">{eyebrow}</p>
        )}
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

/** The one back control for every sub page: a grey pill with the parent's name, 44px tall. */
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
        "glass-card inline-flex min-h-11 max-w-full items-center gap-0.5 rounded-full py-1 pr-4 pl-2 text-[15px] wght-560 text-fg transition-opacity hover:opacity-80",
        className,
      )}
    >
      <ChevronLeft size={18} className="shrink-0" aria-hidden />
      <span className="min-w-0 break-keep [overflow-wrap:anywhere]">{label}</span>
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
    <nav aria-label="복습 화면" className="mb-4 inline-flex gap-1 rounded-[20px] bg-group p-1">
      {REVIEW_TABS.map(({ key, href, label }) => {
        const active = key === current;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center rounded-[16px] px-4 text-[15px]",
              active
                ? "bg-[var(--color-tile)] wght-620 text-fg"
                : "wght-500 text-sub hover:text-fg",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
