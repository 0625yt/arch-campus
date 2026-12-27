import Link from "next/link";
import type { ReactNode } from "react";
import { AuthArch, AuthArchProvider } from "@/components/auth-arch";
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
  /** `form`: the form below builds it (useAuthArch). Pages without it start with the question. */
  arch?: boolean | "form";
  children: ReactNode;
}) {
  return (
    <main className={s.page} data-arch={arch === "form" ? "form" : arch || undefined}>
      {/* No prefetch: for a student who is still signing up, "/" leads to a redirect back to
          this step, and the router would replay that stored redirect after they finish. */}
      <Link href="/" prefetch={false} className={s.brand} aria-label="arch 첫 화면">
        <BrandMark size={28} monochrome className="text-accent" />
        <span>arch</span>
      </Link>
      <AuthArchProvider>
        <div className={s.body}>
          {arch && <AuthArch byForm={arch === "form"} className={s.arch} />}
          <div className={s.main}>
            <h1>{title}</h1>
            {lead && <div className={s.lead}>{lead}</div>}
            {children}
          </div>
        </div>
      </AuthArchProvider>
    </main>
  );
}
