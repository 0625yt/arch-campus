import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { CompareSection } from "./landing/compare-section";
import { HeroDevice } from "./landing/hero-device";
import { Highlights } from "./landing/highlights";
import styles from "./landing/home.module.css";
import { StartSection } from "./landing/install";
import { PRICE_LABEL, SAVED_HOURS } from "./landing/offer";
import { PromiseSection } from "./landing/promise-section";
import { SemesterStory } from "./landing/semester-story";
import { SiteFooter, TopNav } from "./landing/top-nav";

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
              {/* Phones get one sentence and the buttons; the rest is said again right below. */}
              <span className={styles.heroWide}>
                강의자료는 채팅창마다 다시 올리고, 마감은 따로 적고, 복습은 생각날 때만.{" "}
              </span>
              arch는 한 학기 자료를 한 번만 받아 일정, 요약, 문제, 복습으로 알아서 이어 줘요.
            </p>
            <p className={`${styles.heroOffer} ${styles.heroWide} ${styles.heroFade}`}>
              한 학기 약 <strong>{SAVED_HOURS}시간</strong>을 아낄 수 있어요 (예상). 지금은 베타라
              무료, PC 앱에서 내 AI 연결도 무료예요. 플러스는 출시 후 AI 구독이 있으면{" "}
              <strong>{PRICE_LABEL}</strong> 예정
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
              베타 기간 무료, 카드 등록 없이 시작하고 자동 결제도 없어요.{" "}
              <a href="#why" className={`${styles.heroNoteLink} ${styles.heroWide}`}>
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
              <Link href="/plans" className={styles.ctaPrimary}>
                구독 및 설치 보기
              </Link>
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
      <SiteFooter />
    </div>
  );
}
