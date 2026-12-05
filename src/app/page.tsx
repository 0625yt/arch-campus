import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { DaySection } from "./landing/day-section";
import { HeroDevice } from "./landing/hero-device";
import { Highlights } from "./landing/highlights";
import styles from "./landing/home.module.css";
import { PromiseSection } from "./landing/promise-section";
import { SemesterStory } from "./landing/semester-story";

export const dynamic = "force-static";

const START_HREF = "/signup";

/**
 * 첫 방문자용 소개 페이지. 로그인 상태면 proxy가 /dashboard로 먼저 보낸다.
 */
export default function Home() {
  return (
    <div className={`min-h-screen overflow-x-clip ${styles.page}`}>
      <TopNav />
      <main id="main-content">
        <section className={styles.hero} aria-labelledby="landing-title">
          <div className={styles.heroCopy}>
            <p className={`${styles.heroKicker} ${styles.heroLine}`}>대학생을 위한 학기 앱, arch</p>
            <h1 id="landing-title" className={styles.display}>
              <span className={styles.heroLine}>이번 학기,</span>
              <span className={styles.heroLine}>한 화면에.</span>
            </h1>
            <p className={`${styles.lede} ${styles.heroFade}`}>
              시간표와 마감, 강의자료와 복습까지. 흩어져 있던 학기를 한곳에 모으고, 오늘 할 일부터
              보여 드려요.
            </p>
            <div className={`${styles.ctaRow} ${styles.heroFade}`}>
              <Link href={START_HREF} className={styles.ctaPrimary}>
                무료로 시작하기
              </Link>
              <a href="#story" className={styles.ctaText}>
                어떻게 동작하나요
                <ChevronRight size={18} aria-hidden />
              </a>
            </div>
            <p className={`${styles.heroNote} ${styles.heroFade}`}>
              베타 기간 무료, 카드 등록 없이 시작해요
            </p>
          </div>
          <HeroDevice />
        </section>

        <SemesterStory />
        <DaySection />
        <Highlights />
        <PromiseSection />

        <section className={styles.closing} aria-labelledby="closing-title">
          <div className={styles.closingInner}>
            <h2 id="closing-title" className={styles.display}>
              다음 학기 말고,
              <br />
              이번 학기부터.
            </h2>
            <div className={styles.ctaRow}>
              <Link href={START_HREF} className={styles.ctaPrimary}>
                무료로 시작하기
              </Link>
              <Link href="/login" className={styles.ctaText}>
                이미 계정이 있어요
                <ChevronRight size={18} aria-hidden />
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}

function TopNav() {
  return (
    <header className={styles.nav}>
      <div className={styles.navInner}>
        <Link href="/" className={styles.brand} aria-label="arch 처음으로">
          <BrandMark size={22} />
          arch
        </Link>
        <nav className={styles.navLinks} aria-label="주요 메뉴">
          <a href="#story" className={styles.navLink}>
            동작 방식
          </a>
          <a href="#day" className={styles.navLink}>
            오늘
          </a>
          <a href="#highlights" className={styles.navLink}>
            실제 화면
          </a>
          <a href="#promise" className={styles.navLink}>
            내 자료 보호
          </a>
          <ThemeToggle className="!h-11 !w-11 !border-transparent !bg-transparent" />
          <Link href="/login" className={styles.navLogin}>
            로그인
          </Link>
          <Link href={START_HREF} className={styles.navStart}>
            시작하기
          </Link>
        </nav>
      </div>
    </header>
  );
}

function Footer() {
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
