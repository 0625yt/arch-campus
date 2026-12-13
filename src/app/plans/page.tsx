import type { Metadata } from "next";
import styles from "../landing/home.module.css";
import { SiteFooter, TopNav } from "../landing/top-nav";
import { PlansExperience } from "./plans-experience";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "구독 및 설치 · arch",
  description:
    "arch 요금제와 설치형 앱 받기. 일정 관리는 무료, AI는 이미 쓰는 구독을 연결하거나 arch의 AI로.",
};

/**
 * 구독 및 설치. 로그인 여부와 상관없이 열린다(proxy의 공개 경로).
 * 요금제를 고르는 흐름과 설치형 앱을 받는 흐름을 한 페이지에 둔다.
 */
export default function PlansPage() {
  return (
    <div className={`min-h-screen overflow-x-clip ${styles.page}`}>
      <TopNav onLanding={false} />
      <main id="main-content">
        <PlansExperience />
      </main>
      <SiteFooter />
    </div>
  );
}
