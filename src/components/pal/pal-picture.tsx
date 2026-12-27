import type { CSSProperties } from "react";
import { PAL_FORMS, type PalFace, type PalForm, type PalTone, palStill } from "@/lib/pal";
import { cn } from "@/lib/utils";
import spots from "./eye-spots.json";
import { EYE_INK, EYE_LINE, EYES, type Eye } from "./faces";
import styles from "./pal.module.css";

function EyeMark({ ink, paint, line, light }: Eye) {
  return (
    <>
      {ink && <path d={ink} fill={EYE_INK} />}
      {paint?.map(([path, color]) => (
        <path key={path} d={path} fill={color} />
      ))}
      {line && (
        <path d={line} fill="none" stroke={EYE_INK} strokeWidth={EYE_LINE} strokeLinecap="round" />
      )}
      {light && <path d={light} fill="#fff" />}
    </>
  );
}

/** Only the eyes, for picking a face. */
export function PalEyes({ face, className }: { face: PalFace; className?: string }) {
  const [left, right] = EYES[face];
  return (
    <svg viewBox="-3.9 -1.6 7.8 3.2" aria-hidden className={className}>
      <g transform="translate(-2.15 0)">
        <EyeMark {...left} />
      </g>
      <g transform="translate(2.15 0)">
        <EyeMark {...right} />
      </g>
    </svg>
  );
}

/** A still picture of the pal with its eyes on top. Square and decorative; size it with className. */
export function PalPicture({
  form,
  tone,
  face = null,
  small = false,
  className,
}: {
  form: PalForm;
  tone: PalTone;
  /** Null lets the form wear its own. */
  face?: PalFace | null;
  small?: boolean;
  className?: string;
}) {
  const eyes = EYES[face ?? PAL_FORMS[form].face];
  return (
    <span
      aria-hidden
      className={cn(styles.picture, className)}
      style={{ "--pal": `url(${palStill(form, tone, small)})` } as CSSProperties}
    >
      <svg viewBox="0 0 1 1" aria-hidden>
        {spots[form][small ? "small" : "large"].map(([x, y, a, b, c, d], side) => (
          <g key={x} transform={`matrix(${a} ${b} ${c} ${d} ${x} ${y})`}>
            <EyeMark {...eyes[side]} />
          </g>
        ))}
      </svg>
    </span>
  );
}
