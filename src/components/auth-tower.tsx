"use client";

import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { ClayStage } from "@/components/clay-stage/clay-stage";
import { towerView } from "@/components/clay-stage/scene";
import { stackBlocks } from "@/components/clay-stage/stack";
import type { ArchStage, ArchTone } from "@/lib/course-arch";

const TowerContext = createContext<{
  stage: ArchStage;
  setStage: (stage: ArchStage) => void;
} | null>(null);

/** Lets a form on an auth screen fill the tower above it. */
export function AuthTowerProvider({ children }: { children: ReactNode }) {
  const [stage, setStage] = useState<ArchStage>(0);
  const value = useMemo(() => ({ stage, setStage }), [stage]);
  return <TowerContext value={value}>{children}</TowerContext>;
}

/** Fills as many blocks as the form has finished parts. */
export function useAuthTower(stage: ArchStage) {
  const setStage = useContext(TowerContext)?.setStage;
  useEffect(() => setStage?.(stage), [setStage, stage]);
}

/** A day of a student, as on the home screen: two classes, free time, a meeting and a deadline. */
const DAY: Array<{ tone?: ArchTone; h: number }> = [
  { tone: "purple", h: 0.5 },
  { tone: "orange", h: 0.8 },
  { h: 0.5 },
  { tone: "green", h: 0.7 },
  { tone: "blue", h: 0.9 },
];

/** Filled by the form when `byForm`, else a finished day. A press swells a block. */
export function AuthTower({ byForm = false, className }: { byForm?: boolean; className?: string }) {
  const stage = useContext(TowerContext)?.stage ?? 0;
  const [pick, setPick] = useState<string | null>(null);
  const blocks = (
    byForm
      ? stackBlocks("form", "blue", stage)
      : DAY.map((block, index) => ({ ...block, id: `day/${index}` }))
  ).map((block) => ({ ...block, on: block.id === pick }));
  const view = towerView(blocks, { wide: 4, sx: 0.48 });
  return (
    <ClayStage
      className={className}
      scene={{
        towers: [{ id: "auth", blocks }],
        view: byForm ? { ...view, tall: 4, wide: 3.8 } : { ...view, tall: 5.5 },
      }}
      onPick={(id) => setPick(id === pick ? null : id)}
      label=""
    />
  );
}
