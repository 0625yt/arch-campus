import type { CSSProperties } from "react";
import { PAL_TONES, type PalForm, type PalTone, palStill } from "@/lib/pal";
import { cn } from "@/lib/utils";
import styles from "./pal.module.css";

/** A still picture of the pal. Square and decorative; size it with className. */
export function PalPicture({
  form,
  tone,
  small = false,
  className,
}: {
  form: PalForm;
  tone: PalTone;
  small?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(styles.picture, className)}
      style={
        {
          "--pal": `url(${palStill(form, tone, small)})`,
          "--wall": PAL_TONES[tone].colors.wall,
        } as CSSProperties
      }
    />
  );
}
