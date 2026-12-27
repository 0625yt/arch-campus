"use client";

import { useRouter } from "next/navigation";
import { PalStage } from "@/components/pal/pal-stage";
import { type Pal, type PalDay, palForm } from "@/lib/pal";
import { useFresh } from "@/lib/use-fresh";
import styles from "./profile.module.css";

/** The pal on the profile: it starts as its everyday self and turns into the day. */
export function PalHero({ name, pal, day }: { name: string; pal: Pal; day: PalDay | null }) {
  const { refresh } = useRouter();
  useFresh(refresh);
  return (
    <PalStage
      from={pal.form}
      form={palForm(pal, day)}
      tone={pal.tone}
      face={pal.face}
      label={`${name}의 말랑이`}
      className={styles.hero}
    />
  );
}
