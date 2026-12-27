"use client";

import { useEffect, useRef, useState } from "react";
import {
  PAL_FACE_KEYS,
  PAL_FACES,
  PAL_NAME,
  PAL_TONES,
  type PalFace,
  type PalTone,
} from "@/lib/pal";
import { cn } from "@/lib/utils";
import styles from "./pal.module.css";
import type { PalMotion } from "./pal-motion";
import { PalPicture } from "./pal-picture";

/**
 * The living pal. A tap dents it, a long press melts it, and a new `face` runs through
 * its whole body. The still picture shows first, and stays when the device has no WebGL2.
 */
export function PalStage({
  tone,
  face,
  from = face,
  label,
  onMelt,
  className,
}: {
  tone: PalTone;
  face: PalFace;
  /** Start with this face and change to `face` right away. */
  from?: PalFace;
  /** What a screen reader says it is. */
  label: string;
  /** A long press ended: pick the next face. Without it the pal comes back as itself. */
  onMelt?: () => void;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const motion = useRef<PalMotion | null>(null);
  const [first] = useState(from);
  /** Null until the renderer has loaded; false when this device cannot draw it. */
  const [live, setLive] = useState<boolean | null>(null);
  const wanted = useRef({ tone, face, onMelt });

  useEffect(() => {
    wanted.current = { tone, face, onMelt };
    motion.current?.paint(PAL_TONES[tone].colors);
    motion.current?.feel(face);
  }, [tone, face, onMelt]);

  useEffect(() => {
    let gone = false;
    import("./pal-motion")
      .then(({ PalMotion }) => {
        if (gone || !box.current) return;
        motion.current = new PalMotion(box.current, {
          tone: PAL_TONES[wanted.current.tone].colors,
          face: first,
          onMelt: () => wanted.current.onMelt?.(),
          onLost: () => {
            motion.current = null;
            setLive(false);
          },
        });
        setLive(true);
        // Whoever lets the student change faces will need all of them.
        if (wanted.current.onMelt) motion.current.prepare([...PAL_FACE_KEYS, "puddle"]);
        if (wanted.current.face !== first) motion.current.feel(wanted.current.face, 500);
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
      aria-label={`${label} ${PAL_NAME}, ${PAL_FACES[face]} 표정`}
      data-live={live || undefined}
      className={cn(styles.stage, className)}
    >
      <PalPicture tone={tone} face={live === null ? first : face} className={styles.still} />
    </div>
  );
}
