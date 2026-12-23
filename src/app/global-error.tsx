"use client";

import { useEffect } from "react";
import "./fonts/pretendard/pretendard.css";
import "./globals.css";

/** Replaces the root layout when it throws, so it brings its own html, body and styles. */
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    // Log only the digest; the full error can carry server details.
    console.error("[global error]", error.digest ?? "no digest");
  }, [error]);

  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full">
        <title>문제가 생겼어요 · arch</title>
        <div className="flex min-h-screen items-center justify-center px-6 py-16">
          <div className="glass-card w-full max-w-[480px] rounded-[18px] px-7 py-9 text-center sm:px-10 sm:py-12">
            <h1
              className="text-[20px] wght-700 text-[var(--color-apple-ink)] sm:text-[22px]"
              style={{ letterSpacing: "-0.012em" }}
            >
              잠깐, 화면이 멈췄어요
            </h1>
            <p
              className="mt-2.5 text-[13.5px] wght-450 leading-[1.6] text-[var(--color-apple-muted)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              화면을 그리다가 문제가 생겼어요. 다시 시도해 주세요.
            </p>
            {error.digest && (
              <p className="mt-4 font-mono text-[11px] text-[var(--color-apple-muted)]">
                {error.digest}
              </p>
            )}
            <div className="mt-7 flex justify-center">
              <button
                type="button"
                onClick={() => retry()}
                className="rounded-full bg-accent px-3.5 py-2 text-[13px] wght-620 text-on-accent transition-opacity hover:opacity-90"
              >
                다시 시도
              </button>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
