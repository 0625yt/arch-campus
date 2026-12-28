export type ThemeChoice = "system" | "light" | "dark";

const KEY = "arch-theme";

/** What the student picked, or "system" when they never did. */
export function readThemeChoice(): ThemeChoice {
  try {
    const stored = localStorage.getItem(KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

/** Saves the choice and shows it now. The script in the root layout does the switching. */
export function chooseTheme(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // Still changes this page when the browser disallows storage.
  }
  window.dispatchEvent(new CustomEvent(KEY, { detail: choice }));
}
