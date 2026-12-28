export type ThemeChoice = "system" | "light" | "dark";

const KEY = "arch-theme";

/** The choice this page shows although the browser refused to store it. */
let unsaved: ThemeChoice | null = null;

/** What the student picked, or "system" when they never did. */
export function readThemeChoice(): ThemeChoice {
  if (unsaved) return unsaved;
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
    unsaved = null;
  } catch {
    // Still changes this page when the browser disallows storage.
    unsaved = choice;
  }
  window.dispatchEvent(new CustomEvent(KEY, { detail: choice }));
}
