import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import clay from "@/components/clay.module.css";
import { ThemeToggle } from "@/components/theme-toggle";
import { AccountLink } from "../plans/account-link";
import styles from "./home.module.css";

const LANDING_LINKS = [
  { href: "#why", label: "차별점" },
  { href: "#story", label: "동작 방식" },
  { href: "#highlights", label: "실제 화면" },
] as const;

/** On /plans the links stay on the page: signed-in students are sent from / to the dashboard. */
const PLANS_LINKS = [
  { href: "#install", label: "PC 앱" },
  { href: "#pricing", label: "예정 요금" },
  { href: "#faq", label: "자주 묻는 것" },
] as const;

/**
 * Landing and /plans share this bar. On /plans the links point to its own sections.
 * "구독 및 설치" stays visible on phones because it is the main next step.
 */
export function TopNav({ onLanding = true }: { onLanding?: boolean }) {
  return (
    <header className={styles.nav}>
      <div className={styles.navInner}>
        <Link href="/" className={styles.brand} aria-label="arch 처음으로">
          <BrandMark size={22} monochrome className="text-accent" />
          arch
        </Link>
        <nav className={styles.navLinks} aria-label="주요 메뉴">
          {(onLanding ? LANDING_LINKS : PLANS_LINKS).map((link) => (
            <a key={link.href} href={link.href} className={styles.navLink}>
              {link.label}
            </a>
          ))}
          <ThemeToggle className="!h-11 !w-11 !border-transparent !bg-transparent" />
          {onLanding ? (
            <Link href="/login" className={styles.navLogin}>
              로그인
            </Link>
          ) : (
            <AccountLink className={styles.navLogin} />
          )}
          <Link
            href="/plans"
            className={`${clay.white} ${styles.navStart}`}
            aria-current={onLanding ? undefined : "page"}
          >
            구독 및 설치
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.footerInner}>
        <span>arch, 일정부터 복습까지 한곳에</span>
        <span className="flex gap-5">
          <Link href="/terms">이용약관</Link>
          <Link href="/privacy">개인정보처리방침</Link>
        </span>
      </div>
    </footer>
  );
}
