import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { AccountLink } from "../plans/account-link";
import styles from "./home.module.css";

/**
 * Landing and /plans share this bar. On /plans the section links go back to the landing.
 * "구독 및 설치" stays visible on phones because it is the main next step.
 */
export function TopNav({ onLanding = true }: { onLanding?: boolean }) {
  const base = onLanding ? "" : "/";
  return (
    <header className={styles.nav}>
      <div className={styles.navInner}>
        <Link href="/" className={styles.brand} aria-label="arch 처음으로">
          <BrandMark size={22} />
          arch
        </Link>
        <nav className={styles.navLinks} aria-label="주요 메뉴">
          <a href={`${base}#why`} className={styles.navLink}>
            차별점
          </a>
          <a href={`${base}#story`} className={styles.navLink}>
            동작 방식
          </a>
          <a href={`${base}#highlights`} className={styles.navLink}>
            실제 화면
          </a>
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
            className={styles.navStart}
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
