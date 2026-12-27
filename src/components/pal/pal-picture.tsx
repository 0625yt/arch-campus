import type { CSSProperties } from "react";
import { type PalFace, type PalTone, palStill } from "@/lib/pal";
import { cn } from "@/lib/utils";
import styles from "./pal.module.css";

/** A still picture of the pal. Square and decorative; size it with className. */
export function PalPicture({
  tone,
  face,
  small = false,
  className,
}: {
  tone: PalTone;
  face: PalFace;
  small?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(styles.picture, className)}
      style={{ "--pal": `url(${palStill(face, tone, small)})` } as CSSProperties}
    />
  );
}
