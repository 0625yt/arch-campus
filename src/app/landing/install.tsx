import { ChevronRight, Globe, Monitor, Sparkles } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { formatWon, PLANS } from "@/lib/plans";
import styles from "./home.module.css";

const FEATURES = [
  { name: "일정", body: "시간표 사진과 강의계획서로 한 학기 수업·시험·과제가 캘린더에 들어가요" },
  { name: "공부", body: "강의자료를 넣으면 과목별로 요약, 연습 문제, 복습 카드까지 이어져요" },
  {
    name: "복습",
    body: "잊을 때쯤 다시 볼 카드를 먼저 보여 주고, 틀린 문제는 근거와 함께 다시 나와요",
  },
  { name: "도구", body: "과제 공지를 넣으면 제출 조건표를 만들고 초안 준비까지 도와요" },
] as const;

const SHOTS = [
  {
    label: "홈",
    src: "/landing/app-home-phone.jpg",
    alt: "휴대폰 홈 화면. 다음 수업과 오늘 흐름이 보인다.",
  },
  {
    label: "공부",
    src: "/landing/app-study-phone.jpg",
    alt: "휴대폰 공부 화면. 과목마다 넣기, 요약, 문제, 복습 단계와 다음 할 일 버튼이 있다.",
  },
  {
    label: "도구",
    src: "/landing/app-tools-phone.jpg",
    alt: "휴대폰 도구 화면. 과제 공지를 넣으면 조건표를 만드는 단계가 보인다.",
  },
] as const;

const PATHS = [
  {
    key: "yes",
    icon: Monitor,
    title: "네, 쓰는 AI가 있어요",
    plan: "내 AI 연결",
    body: "ChatGPT·Claude·Gemini를 PC 앱에 연결해서 더 싸게. 휴대폰에서는 결과를 봐요.",
    href: "/plans?ai=yes#pricing",
    cta: "내 AI 연결 보기",
  },
  {
    key: "no",
    icon: Sparkles,
    title: "아직 없어요",
    plan: "플러스",
    body: "arch의 AI로 웹·휴대폰·PC 어디서나 바로. 따로 AI 구독이 필요 없어요.",
    href: "/plans?ai=no#pricing",
    cta: "플러스 보기",
  },
] as const;

const PLAN_PRICE: Record<"yes" | "no", string> = {
  yes: priceOf("byo"),
  no: priceOf("plus"),
};

function priceOf(id: "byo" | "plus") {
  const plan = PLANS.find((p) => p.id === id);
  return plan ? `월 ${formatWon(plan.month)}` : "";
}

/**
 * 첫 화면 바로 다음 장면. "지금 쓰는 AI가 있나요?" 하나로 길을 나누고
 * 요금제·설치는 /plans에서 이어 간다. 일정 관리는 누구나 무료라는 걸 같이 보여 준다.
 */
export function StartSection() {
  return (
    <section id="start" className={styles.start} aria-labelledby="start-title">
      <div className={styles.startIntro}>
        <p className={styles.startKicker}>구독 및 설치</p>
        <h2 id="start-title" className={styles.headline} tabIndex={-1}>
          지금 쓰는 AI가
          <br />
          있나요?
        </h2>
        <p className={styles.lede}>
          있으면 PC 앱에 연결해서 싸게, 없으면 arch의 AI로 바로. 시간표·일정·복습 카드는 누구나
          무료예요.
        </p>
      </div>

      <ul className={styles.startGrid} data-cols="3" aria-label="시작하는 방법">
        {PATHS.map((path) => (
          <li key={path.key}>
            <p className={styles.startCardTitle}>
              <path.icon size={18} aria-hidden />
              {path.title}
            </p>
            <p className={styles.startCardPlan}>
              {path.plan} <strong>{PLAN_PRICE[path.key]}</strong>
            </p>
            <p className={styles.startCardBody}>{path.body}</p>
            <Link href={path.href} className={styles.startButton}>
              {path.cta}
              <ChevronRight size={17} aria-hidden />
            </Link>
          </li>
        ))}
        <li>
          <p className={styles.startCardTitle}>
            <Globe size={18} aria-hidden />
            일단 무료로 써 볼래요
          </p>
          <p className={styles.startCardPlan}>
            무료 <strong>0원</strong>
          </p>
          <p className={styles.startCardBody}>
            설치 없이 이 브라우저에서 바로. AI는 맛보기로 써 볼 수 있어요.
          </p>
          <Link href="/signup" className={styles.startButtonQuiet}>
            무료로 시작
            <ChevronRight size={17} aria-hidden />
          </Link>
        </li>
      </ul>
      <p className={styles.startMore}>
        <Link href="/plans">
          요금제 전체와 설치 파일 받기
          <ChevronRight size={15} aria-hidden />
        </Link>
      </p>

      <dl className={styles.startFeatures}>
        {FEATURES.map((feature) => (
          <div key={feature.name}>
            <dt>{feature.name}</dt>
            <dd>{feature.body}</dd>
          </div>
        ))}
      </dl>

      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: 좁은 화면에서 가로로 넘기는 목록이라 키보드로도 스크롤할 수 있게 포커스를 받는다 */}
      <ul className={styles.startShots} tabIndex={0} aria-label="휴대폰으로 본 실제 화면">
        {SHOTS.map((shot) => (
          <li key={shot.src}>
            <div className={styles.startPhone}>
              <Image
                src={shot.src}
                alt={shot.alt}
                width={780}
                height={1688}
                sizes="(max-width: 639px) 60vw, 260px"
              />
            </div>
            <span>{shot.label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
