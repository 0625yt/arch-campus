import { ChevronRight } from "lucide-react";
import Link from "next/link";
import clay from "@/components/clay.module.css";
import { type ArchTone, archFull } from "@/lib/course-arch";
import { CompareSection } from "./landing/compare-section";
import { HeroArch } from "./landing/hero-arch";
import shared from "./landing/home.module.css";
import { StartSection } from "./landing/install";
import styles from "./landing/landing.module.css";
import { PromiseSection } from "./landing/promise-section";
import { Screens } from "./landing/screens";
import { SemesterStory } from "./landing/semester-story";
import { SiteFooter, TopNav } from "./landing/top-nav";

export const dynamic = "force-static";

const START_HREF = "/signup";

/** A term's courses, every one finished. */
const TERM: ArchTone[] = ["orange", "green", "blue", "purple", "pink"];

/**
 * 첫 방문자용 소개 페이지. 로그인 상태면 proxy가 /dashboard로 먼저 보낸다.
 */
export default function Home() {
  return (
    <div className={`min-h-screen overflow-x-clip ${shared.page}`}>
      <TopNav />
      <main id="main-content">
        <section className={styles.hero} aria-labelledby="landing-title">
          <HeroArch />
          <div className={styles.heroCopy}>
            <p className={styles.kicker}>AI 구독, 이미 하고 계시죠</p>
            <h1 id="landing-title">
              그런데 학기 관리는
              <br />
              아직 손으로?
            </h1>
            <p className={styles.lede}>
              arch는 한 학기 자료를 한 번만 받아 일정, 요약, 문제, 복습으로 알아서 이어 줘요.
            </p>
            <div className={styles.ctaRow}>
              <a href="#start" className={`${clay.clay} ${styles.cta}`}>
                바로 시작해 보세요
              </a>
              <Link href={START_HREF} className={styles.textLink}>
                웹에서 바로 쓰기
                <ChevronRight size={18} aria-hidden />
              </Link>
            </div>
            <p className={styles.heroNote}>
              베타 기간 무료, 카드 등록 없이 시작하고 자동 결제도 없어요.
            </p>
          </div>
        </section>

        <StartSection />
        <SemesterStory />
        <Screens />
        <CompareSection />
        <PromiseSection />

        <section className={styles.closing} aria-labelledby="closing-title">
          <div className={styles.term} aria-hidden>
            {TERM.map((tone) => (
              // biome-ignore lint/performance/noImgElement: a small render that is already sized
              <img key={tone} src={archFull(tone, true)} alt="" loading="lazy" />
            ))}
          </div>
          <h2 id="closing-title" className={styles.headline}>
            다음 학기 말고,
            <br />
            이번 학기부터
          </h2>
          <div className={styles.ctaRow}>
            <Link href={START_HREF} className={`${clay.clay} ${styles.cta}`}>
              무료로 시작하기
            </Link>
            <Link href="/plans" className={styles.textLink}>
              구독 및 설치 보기
              <ChevronRight size={18} aria-hidden />
            </Link>
          </div>
          <p className={styles.heroNote}>
            이미 계정이 있나요?{" "}
            <Link href="/login" className={styles.inlineLink}>
              로그인
            </Link>
          </p>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
