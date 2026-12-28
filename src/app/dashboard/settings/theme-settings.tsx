"use client";

import { useEffect, useState } from "react";
import styles from "@/components/plain.module.css";
import { chooseTheme, readThemeChoice, type ThemeChoice } from "@/lib/theme";

const CHOICES: ReadonlyArray<{ value: ThemeChoice; label: string }> = [
  { value: "system", label: "기기 설정" },
  { value: "light", label: "밝게" },
  { value: "dark", label: "어둡게" },
];

export function ThemeSettings() {
  const [choice, setChoice] = useState<ThemeChoice | null>(null);

  useEffect(() => {
    const sync = () => setChoice(readThemeChoice());
    sync();
    // The button in the top bar changes the same choice.
    window.addEventListener("arch-theme", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("arch-theme", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return (
    <section className={`${styles.section} fade-up fade-up-3`} aria-labelledby="theme-title">
      <h2 id="theme-title" className={styles.title}>
        화면 모드
      </h2>
      <p className={styles.lead}>
        기기 설정을 고르면 휴대폰이나 컴퓨터가 어두워질 때 같이 바뀌어요.
      </p>
      <fieldset className={`${styles.segments} mt-4`} aria-label="화면 모드">
        {CHOICES.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={choice === value}
            onClick={() => {
              chooseTheme(value);
              setChoice(value);
            }}
          >
            {label}
          </button>
        ))}
      </fieldset>
    </section>
  );
}
