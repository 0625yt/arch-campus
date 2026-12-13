/** Scroll to a section and move focus to its heading, without adding history entries. */
export function focusSection(id: string) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const section = document.getElementById(id);
  section?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  const heading = section?.querySelector<HTMLElement>("h2, h3");
  heading?.focus({ preventScroll: true });
}
