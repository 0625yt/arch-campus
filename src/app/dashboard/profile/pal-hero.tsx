"use client";

import { useRouter } from "next/navigation";
import { PalStage } from "@/components/pal/pal-stage";
import { type Pal, type PalDay, palFace } from "@/lib/pal";
import { useFresh } from "@/lib/use-fresh";
import styles from "./profile.module.css";

/** The pal on the profile: it starts with its everyday face and then reacts to the day. */
export function PalHero({ name, pal, day }: { name: string; pal: Pal; day: PalDay | null }) {
  const { refresh } = useRouter();
  useFresh(refresh);
  return (
    <PalStage
      from={pal.face}
      face={palFace(pal, day)}
      tone={pal.tone}
      label={`${name}의`}
      className={styles.hero}
    />
  );
}
