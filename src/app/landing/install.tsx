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
    key: "free",
    icon: Globe,
    title: "웹에서 바로",
    planId: "free",
    body: "설치 없이 이 브라우저와 휴대폰에서. 일정·시간표·복습 카드는 계속 무료예요.",
    href: "/signup",
    cta: "무료로 시작",
    quiet: false,
  },
  {
    key: "byo",
    icon: Monitor,
    title: "PC 앱에서 내 AI로",
    planId: "own",
    body: "이미 쓰는 ChatGPT·Claude·Gemini를 연결해서 자료를 요약하고 문제를 만들어요.",
    href: "/plans#install",
    cta: "PC 앱 받기",
    quiet: false,
  },
  {
    key: "plus",
    icon: Sparkles,
    title: "AI 구독 없이 어디서나",
    planId: "plus",
    body: "arch의 AI로 휴대폰에서도 요약·질문·문제까지. 따로 AI를 결제하지 않아도 돼요.",
    href: "/plans#pricing",
    cta: "예정 요금 보기",
    quiet: true,
  },
] as const;

/** What the card costs. Connecting your own AI is free; paid plans are cheaper with it. */
function planLabel(id: "free" | "own" | "plus") {
  const plan = PLANS.find((p) => p.id === "plus");
  if (!plan || id === "free") return { name: "무료", price: "0원", note: "" };
  if (id === "own") {
    return {
      name: "연결은",
      price: "무료",
      note: `플러스는 AI 구독이 있으면 월 ${formatWon(plan.byoMonth)} (출시 후 예정)`,
    };
  }
  return { name: plan.name, price: `월 ${formatWon(plan.month)}`, note: "정식 출시 후 예정 요금" };
}

/**
 * 첫 화면 바로 다음 장면. 세 가지 시작 방법을 각자의 목적지로 바로 잇는다.
 * 요금제 비교와 설치 파일은 /plans(구독 및 설치)에서.
 */
export function StartSection() {
  return (
    <section id="start" className={styles.start} aria-labelledby="start-title">
      <div className={styles.startIntro}>
        <p className={styles.startKicker}>구독 및 설치</p>
        <h2 id="start-title" className={styles.headline} tabIndex={-1}>
          편한 방법으로
          <br />
          시작하세요
        </h2>
        <p className={styles.lede}>
          지금은 무료 베타라 카드 등록 없이 모두 써 볼 수 있어요. 베타가 끝나도 자동으로 결제되지
          않아요.
        </p>
      </div>

      <ul className={styles.startGrid} data-cols="3" aria-label="시작하는 방법">
        {PATHS.map((path) => {
          const label = planLabel(path.planId);
          return (
            <li key={path.key}>
              <p className={styles.startCardTitle}>
                <path.icon size={18} aria-hidden />
                {path.title}
              </p>
              <p className={styles.startCardPlan}>
                {label.name} <strong>{label.price}</strong>
              </p>
              {label.note && <p className={styles.startCardNote}>{label.note}</p>}
              <p className={styles.startCardBody}>{path.body}</p>
              <Link
                href={path.href}
                className={path.quiet ? styles.startButtonQuiet : styles.startButton}
              >
                {path.cta}
                <ChevronRight size={17} aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
      <p className={styles.startMore}>
        <Link href="/plans">
          요금제 전체와 설치 안내 보기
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
