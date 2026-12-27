import type { CSSProperties } from "react";
import { PAL_TONES, type PalTone } from "@/lib/pal";
import styles from "./profile.module.css";

/**
 * The pal's own colour, running from the top of the screen into the page. Goes beside AppleShell,
 * not inside: a moving parent would hold it to its own box while a page arrives.
 */
export function PalWash({ tone }: { tone: PalTone }) {
  const [top, mid, low] = PAL_TONES[tone].colors;
  return (
    <div
      aria-hidden
      data-pal-wash
      className={styles.wash}
      style={{ "--top": top, "--mid": mid, "--low": low } as CSSProperties}
    />
  );
}
