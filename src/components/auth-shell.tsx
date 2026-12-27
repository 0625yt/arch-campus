import Link from "next/link";
import type { ReactNode } from "react";
import { CourseArch } from "@/components/course-arch";
import s from "./auth-shell.module.css";
import { BrandMark } from "./brand-mark";

/** Every screen before the app: white paper, the clay arch, one sentence, one thing to do. */
export function AuthShell({
  title,
  lead,
  arch = false,
  children,
}: {
  title: ReactNode;
  lead?: ReactNode;
  /** The arch belongs to the short pages; long forms start with the question itself. */
  arch?: boolean;
  children: ReactNode;
}) {
  return (
    <main className={s.page} data-arch={arch || undefined}>
      <Link href="/" className={s.brand} aria-label="arch 첫 화면">
        <BrandMark size={28} monochrome className="text-accent" />
        <span>arch</span>
      </Link>
      <div className={s.body}>
        {arch && <CourseArch tone="blue" stage={4} className={s.arch} />}
        <h1>{title}</h1>
        {lead && <div className={s.lead}>{lead}</div>}
        {children}
      </div>
    </main>
  );
}
