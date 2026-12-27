"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import { PAL_FORMS, PAL_TONES, type PalForm, type PalTone } from "@/lib/pal";
import { cn } from "@/lib/utils";
import styles from "./pal.module.css";
import type { PalMotion } from "./pal-motion";
import { PalPicture } from "./pal-picture";

/**
 * The living pal. A tap dents it, a long press squishes it flat, and a new `form` makes it squish
 * down and pop up dressed for that. The still picture shows first, and stays when the device has no WebGL2.
 */
export function PalStage({
  form,
  tone,
  from = form,
  label,
  onMelt,
  className,
}: {
  form: PalForm;
  tone: PalTone;
  /** Start as this form and turn into `form` right away. */
  from?: PalForm;
  /** What a screen reader says it is. */
  label: string;
  /** A long press ended: pick the next form. Without it the pal comes back as itself. */
  onMelt?: () => void;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const motion = useRef<PalMotion | null>(null);
  const [first] = useState(from);
  /** Null until the renderer has loaded; false when this device cannot draw it. */
  const [live, setLive] = useState<boolean | null>(null);
  const wanted = useRef({ form, tone, onMelt });

  useEffect(() => {
    wanted.current = { form, tone, onMelt };
    motion.current?.become(form);
    motion.current?.paint(PAL_TONES[tone].colors);
  }, [form, tone, onMelt]);

  useEffect(() => {
    let gone = false;
    import("./pal-motion")
      .then(({ PalMotion }) => {
        if (gone || !box.current) return;
        motion.current = new PalMotion(box.current, {
          form: first,
          tone: PAL_TONES[wanted.current.tone].colors,
          onMelt: () => wanted.current.onMelt?.(),
          onLost: () => {
            motion.current = null;
            setLive(false);
          },
        });
        setLive(true);
        if (wanted.current.form !== first) motion.current.become(wanted.current.form, 500);
      })
      // No WebGL2, or the file did not load: the still picture stays.
      .catch(() => {
        if (!gone) setLive(false);
      });
    return () => {
      gone = true;
      motion.current?.close();
      motion.current = null;
      setLive(null);
    };
  }, [first]);

  return (
    <div
      ref={box}
      role="img"
      aria-label={`${label}, ${PAL_FORMS[form].name} 모습`}
      data-live={live || undefined}
      className={cn(styles.stage, className)}
      style={{ "--wall": PAL_TONES[tone].colors.wall } as CSSProperties}
    >
      <PalPicture form={live === null ? first : form} tone={tone} className={styles.still} />
    </div>
  );
}
