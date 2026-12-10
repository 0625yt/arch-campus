import { ArrowLeft } from "lucide-react";
import Link from "next/link";

/**
 * Tool page header: back link bar plus the tool name as h1 and one plain line under it.
 * Working screens lead with the tool name; slogan headlines and two-tone titles read as a
 * generated landing page (DESIGN.md §10), so this header no longer offers them.
 */

export function AppleHeroTopBar({
  back,
  chip,
}: {
  back?: { href: string; label: string };
  chip?: string;
}) {
  return (
    <header className="fade-up flex min-h-11 items-center justify-between gap-3">
      {back ? (
        <Link
          href={back.href}
          className="group -ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-[12px] wght-560 text-[var(--color-apple-muted)] transition-colors hover:bg-surface-strong hover:text-[var(--color-apple-ink)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          <ArrowLeft
            aria-hidden
            size={14}
            strokeWidth={1.7}
            className="transition-transform group-hover:-translate-x-0.5 motion-reduce:transform-none"
          />
          {back.label}
        </Link>
      ) : (
        <span />
      )}
      {chip && <span className="text-[11px] wght-560 text-[var(--color-apple-muted)]">{chip}</span>}
    </header>
  );
}

export interface AppleHeroProps {
  /** The tool or page name. Rendered as the h1 so a working screen leads with what it is. */
  title: string;
  /** One plain sentence on what the screen does. */
  sub?: string;
  className?: string;
}

export function AppleHero({ title, sub, className = "" }: AppleHeroProps) {
  if (process.env.NODE_ENV !== "production" && (title.endsWith(".") || title.endsWith("。"))) {
    console.warn(`[AppleHero] 헤더는 이름표이지 문장이 아니에요. 마침표 제거 권장: "${title}"`);
  }

  return (
    <section className={`mt-4 fade-up fade-up-1 sm:mt-6 ${className}`}>
      <h1 className="break-keep text-3xl wght-700 tracking-tight text-fg sm:text-4xl">{title}</h1>
      {sub && (
        <p className="mt-2 max-w-[600px] break-keep text-[14px] leading-[1.6] wght-450 text-fg-muted sm:text-[15px]">
          {sub}
        </p>
      )}
    </section>
  );
}
