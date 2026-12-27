"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { BuildingArch } from "@/components/course-arch";
import type { ArchStage } from "@/lib/course-arch";

const ArchContext = createContext<{
  stage: ArchStage;
  setStage: (stage: ArchStage) => void;
} | null>(null);

/** Lets a form on an auth screen build the arch above it. */
export function AuthArchProvider({ children }: { children: ReactNode }) {
  const [stage, setStage] = useState<ArchStage>(0);
  const value = useMemo(() => ({ stage, setStage }), [stage]);
  return <ArchContext value={value}>{children}</ArchContext>;
}

/** Places as many stones as the form has finished parts. */
export function useAuthArch(stage: ArchStage) {
  const setStage = useContext(ArchContext)?.setStage;
  useEffect(() => setStage?.(stage), [setStage, stage]);
}

const SQUISH: Keyframe[] = [
  { scale: "1", easing: "ease-out" },
  { scale: "1.06 0.9", offset: 0.25, easing: "ease-in-out" },
  { scale: "0.97 1.04", offset: 0.6, easing: "ease-in-out" },
  { scale: "1" },
];

/** Built by the form when `byForm`, else on its own as the page opens. Gives when pressed. */
export function AuthArch({ byForm = false, className }: { byForm?: boolean; className?: string }) {
  const formStage = useContext(ArchContext)?.stage ?? 0;
  const [built, setBuilt] = useState<ArchStage>(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (byForm || built === 4) return;
    const timer = setTimeout(() => setBuilt((built + 1) as ArchStage), built ? 130 : 260);
    return () => clearTimeout(timer);
  }, [byForm, built]);

  useEffect(() => {
    const arch = ref.current;
    if (!arch) return;
    const press = () => {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      arch.firstElementChild?.animate(SQUISH, { duration: 480 });
    };
    arch.addEventListener("click", press);
    return () => arch.removeEventListener("click", press);
  }, []);

  return (
    <div ref={ref} className={className}>
      <BuildingArch placed={byForm ? formStage : built} />
    </div>
  );
}
