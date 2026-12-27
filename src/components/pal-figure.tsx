import type { CSSProperties } from "react";
import { type Pal, type PalFace, palLayers } from "@/lib/pal";
import { cn } from "@/lib/utils";
import styles from "./pal-figure.module.css";

/** The student's clay pal, stacked from its rendered layers. Square; size it with className. */
export function PalFigure({
  pal,
  face = pal.face,
  small = false,
  label,
  className,
  style,
}: {
  pal: Pal;
  face?: PalFace;
  small?: boolean;
  /** Read out when set; otherwise the figure is decoration. */
  label?: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      className={cn(styles.figure, className)}
      style={style}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {palLayers(pal, face, small).map((src) => (
        <span key={src} className={styles.layer} style={{ backgroundImage: `url(${src})` }} />
      ))}
    </span>
  );
}
