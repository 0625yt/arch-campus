"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { chooseTheme } from "@/lib/theme";

/**
 * 다크/라이트 토글.
 *
 * - 누르면 그 선택을 저장한다(lib/theme.ts). 고른 적이 없으면 기기 설정을 따른다.
 *   다시 기기 설정을 따르게 하는 곳은 설정의 화면 모드.
 * - layout.tsx inline script가 hydration 전에 dataset.theme을 설정해서 first paint 깜빡 없음.
 * - 이 컴포넌트는 mount 후 dataset 값을 읽어 state 동기화.
 *
 * 작동 범위: html[data-theme="dark"] 셀렉터가 globals.css의 다크 토큰 블록 활성화.
 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const [theme, setTheme] = useState<"light" | "dark">("light");

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const root = document.documentElement;
    const sync = () => setTheme(root.dataset.theme === "dark" ? "dark" : "light");
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);

  const toggle = () => chooseTheme(theme === "dark" ? "light" : "dark");

  return (
    <button
      type="button"
      data-theme-boot={mounted ? undefined : ""}
      onClick={toggle}
      aria-label={theme === "dark" ? "라이트 모드로 전환" : "다크 모드로 전환"}
      className={`spring-press inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--color-apple-hairline-soft)] bg-[var(--color-apple-pearl)]/70 text-[var(--color-apple-muted)] backdrop-blur-md transition-colors hover:bg-[var(--color-surface-cream)] hover:text-[var(--color-apple-ink)] ${className}`}
    >
      {theme === "dark" ? (
        <Sun aria-hidden size={16} strokeWidth={1.7} />
      ) : (
        <Moon aria-hidden size={16} strokeWidth={1.7} />
      )}
    </button>
  );
}
