import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { CompareSection } from "./landing/compare-section";
import { HeroDevice } from "./landing/hero-device";
import { Highlights } from "./landing/highlights";
import styles from "./landing/home.module.css";
import { StartSection } from "./landing/install";
import { PRICE_LABEL, SAVED_HOURS } from "./landing/offer";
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
            <p className={`${styles.heroKicker} ${styles.heroLine}`}>AI 구독, 이미 하고 계시죠</p>
            <h1 id="landing-title" className={styles.display}>
              <span className={styles.heroLine}>그런데 학기 관리는</span>
              <span className={styles.heroLine}>아직 손으로?</span>
            </h1>
            <p className={`${styles.lede} ${styles.heroFade}`}>
              강의자료는 채팅창마다 다시 올리고, 마감은 따로 적고, 복습은 생각날 때만. arch는 한
              학기 자료를 한 번만 받아 일정, 요약, 문제, 복습으로 알아서 이어 줘요.
            </p>
            <p className={`${styles.heroOffer} ${styles.heroFade}`}>
              <strong>{PRICE_LABEL}</strong>이면 한 학기 약 <strong>{SAVED_HOURS}시간</strong>을
              아낄 수 있어요 (예상)
            </p>
            <div className={`${styles.ctaRow} ${styles.heroFade}`}>
              <a href="#start" className={styles.ctaPrimary}>
                바로 시작해 보세요
              </a>
              <Link href={START_HREF} className={styles.ctaText}>
                웹에서 바로 쓰기
                <ChevronRight size={18} aria-hidden />
              </Link>
            </div>
            <p className={`${styles.heroNote} ${styles.heroFade}`}>
              베타 기간 무료, 카드 등록 없이 시작해요.{" "}
              <a href="#why" className={styles.heroNoteLink}>
                시간 계산 기준 보기
                <ChevronRight size={14} aria-hidden />
              </a>
            </p>
          </div>
          <HeroDevice />
        </section>

        <StartSection />
        <CompareSection />
        <SemesterStory />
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
              <a href="#start" className={styles.ctaPrimary}>
                앱 받고 시작하기
              </a>
              <Link href={START_HREF} className={styles.ctaText}>
                무료로 시작하기
                <ChevronRight size={18} aria-hidden />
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
          <a href="#why" className={styles.navLink}>
            차별점
          </a>
          <a href="#story" className={styles.navLink}>
            동작 방식
          </a>
          <a href="#highlights" className={styles.navLink}>
            실제 화면
          </a>
          <ThemeToggle className="!h-11 !w-11 !border-transparent !bg-transparent" />
          <Link href="/login" className={styles.navLogin}>
            로그인
          </Link>
          <a href="#start" className={styles.navStart}>
            앱 받기
          </a>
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
