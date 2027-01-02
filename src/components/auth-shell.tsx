import Link from "next/link";
import type { ReactNode } from "react";
import { AuthTower, AuthTowerProvider } from "@/components/auth-tower";
import s from "./auth-shell.module.css";
import { BrandMark } from "./brand-mark";

/** Every screen before the app: white paper, the clay tower, one sentence, one thing to do. */
export function AuthShell({
  title,
  lead,
  tower = false,
  children,
}: {
  title: ReactNode;
  lead?: ReactNode;
  /** `form`: the form below fills it (useAuthTower). Pages without it start with the question. */
  tower?: boolean | "form";
  children: ReactNode;
}) {
  return (
    <main className={s.page} data-tower={tower === "form" ? "form" : tower || undefined}>
      {/* No prefetch: for a student who is still signing up, "/" leads to a redirect back to
          this step, and the router would replay that stored redirect after they finish. */}
      <Link href="/" prefetch={false} className={s.brand} aria-label="arch 첫 화면">
        <BrandMark size={28} monochrome className="text-accent" />
        <span>arch</span>
      </Link>
      <AuthTowerProvider>
        <div className={s.body}>
          {tower && <AuthTower byForm={tower === "form"} className={s.tower} />}
          <div className={s.main}>
            <h1>{title}</h1>
            {lead && <div className={s.lead}>{lead}</div>}
            {children}
          </div>
        </div>
      </AuthTowerProvider>
    </main>
  );
}
