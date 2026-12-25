import Link from "next/link";
import plain from "./plain.module.css";

/**
 * Apple 톤 빈 상태: 제목, 한 줄 설명, 버튼.
 *
 * headline 사이즈(18/20/24)와 CTA 색상(ink·action·ghost)을 prop으로 변주.
 *
 * 사용:
 *   <AppleEmptyState
 *     title="아직 만든 문제가 없어요"
 *     sub="자료를 올리고 요약을 만들면, 그 자리에서 바로 만들 수 있어요"
 *     ctaPrimary={{ href: "/dashboard/study", label: "자료 올리러 가기" }}
 *   />
 *
 * AI 티 가드:
 *  - title 끝 마침표 dev warn.
 *  - sub는 본문성 1문장이라 마침표 허용. 단 「~드릴게요」 어시스턴트체 warn.
 */

export interface AppleEmptyCta {
  href: string;
  label: string;
  /** "ghost"만 회색 버튼, 나머지는 파란 돌 버튼. */
  tone?: "primary" | "action" | "ghost";
}

export interface AppleEmptyStateProps {
  title: string;
  sub?: string;
  /** title 위에 작게 깔리는 uppercase 라벨 — review 페이지의 "지금 복습할 오답이 없어요" 톤. */
  eyebrow?: string;
  eyebrowColor?: string;
  /** title 사이즈. 기본 20. */
  size?: "sm" | "md" | "lg";
  ctaPrimary?: AppleEmptyCta;
  ctaSecondary?: AppleEmptyCta;
  className?: string;
}

const TITLE_SIZE = {
  sm: "text-[20px]",
  md: "text-[22px]",
  lg: "text-[24px]",
} as const;

const CTA_CLASS = { primary: plain.main, action: plain.main, ghost: plain.button } as const;

export function AppleEmptyState({
  title,
  sub,
  eyebrow,
  eyebrowColor = "var(--color-apple-success)",
  size = "md",
  ctaPrimary,
  ctaSecondary,
  className = "",
}: AppleEmptyStateProps) {
  if (process.env.NODE_ENV !== "production") {
    if (title.endsWith(".") || title.endsWith("。")) {
      console.warn(`[AppleEmptyState] title 끝 마침표 권장 X: "${title}"`);
    }
    if (sub?.endsWith("드릴게요.") || sub?.includes("도와드릴게요")) {
      console.warn(`[AppleEmptyState] 어시스턴트체 카피: "${sub}"`);
    }
  }

  return (
    <section className={`py-4 fade-up ${className}`}>
      {eyebrow && (
        <p
          className="text-[15px] wght-560"
          style={{ color: `color-mix(in srgb, ${eyebrowColor} 60%, var(--color-fg))` }}
        >
          {eyebrow}
        </p>
      )}
      <p
        className={`${TITLE_SIZE[size]} ${eyebrow ? "mt-1" : ""} wght-620 text-[var(--color-apple-ink)]`}
      >
        {title}
      </p>
      {sub && (
        <p className="mt-1.5 max-w-[460px] text-[16px] leading-[1.6] wght-450 text-[var(--color-apple-muted)]">
          {sub}
        </p>
      )}
      {(ctaPrimary || ctaSecondary) && (
        <div className="mt-6 flex flex-wrap gap-2">
          {ctaPrimary && (
            <Link href={ctaPrimary.href} className={CTA_CLASS[ctaPrimary.tone ?? "primary"]}>
              {ctaPrimary.label}
            </Link>
          )}
          {ctaSecondary && (
            <Link href={ctaSecondary.href} className={CTA_CLASS[ctaSecondary.tone ?? "ghost"]}>
              {ctaSecondary.label}
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
