"use client";

import Link from "next/link";
import { preferOwnAi, useOwnAi } from "@/lib/own-ai/use-own-ai";
import { cn } from "@/lib/utils";

/**
 * Which AI makes this: the student's own (PC app only) or ours. Browsers show nothing.
 */
export function AiSourceToggle({
  disabled = false,
  className,
}: {
  disabled?: boolean;
  className?: string;
}) {
  const own = useOwnAi();
  if (own.status === "none") return null;
  if (own.status !== "ready" && own.status !== "checking")
    return (
      <p
        className={cn(
          "text-[12px] leading-[1.55] wght-450 text-[var(--color-apple-muted)]",
          className,
        )}
      >
        {own.status === "update" ? (
          "PC 앱을 새 버전으로 바꾸면 내 AI로 만들고 저장할 수 있어요. 앱을 껐다 켜면 업데이트가 확인돼요."
        ) : (
          <>
            내 AI를 연결하면 arch 한도를 쓰지 않고 만들 수 있어요.{" "}
            <Link
              href="/dashboard/settings#desktop-ai-heading"
              className="wght-560 text-[var(--color-apple-action)] underline-offset-2 hover:underline"
            >
              연결하기
            </Link>
          </>
        )}
      </p>
    );
  return (
    <fieldset disabled={disabled} className={className}>
      <legend className="text-[12px] wght-700 text-[var(--color-apple-muted)]">만들 AI</legend>
      <div className="mt-2 inline-flex gap-1 rounded-full bg-surface-strong p-1">
        {[
          { mine: true, label: `내 ${own.label}` },
          { mine: false, label: "arch AI" },
        ].map(({ mine, label }) => (
          <button
            key={label}
            type="button"
            aria-pressed={own.preferred === mine}
            onClick={() => preferOwnAi(mine)}
            className={cn(
              "min-h-10 rounded-full px-4 text-[13px] wght-620 transition-colors disabled:cursor-not-allowed disabled:opacity-60",
              own.preferred === mine
                ? "bg-white text-[var(--color-apple-ink)] shadow-sm"
                : "text-[var(--color-apple-muted)] hover:text-[var(--color-apple-ink)]",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[11.5px] leading-[1.5] wght-450 text-[var(--color-apple-muted)]">
        {own.checking
          ? "내 AI 연결을 확인하고 있어요. 잠깐만 기다려 주세요."
          : own.preferred
            ? "내 계정 사용량으로 만들고 arch 한도는 줄지 않아요. 끝날 때까지 앱을 켜 두세요."
            : "arch 한도에서 빠져요."}
      </p>
    </fieldset>
  );
}
