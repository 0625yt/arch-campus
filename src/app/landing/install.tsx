import { ChevronRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import clay from "@/components/clay.module.css";
import { formatWon, PLANS } from "@/lib/plans";
import styles from "./landing.module.css";

const PATHS = [
  {
    key: "free",
    image: "/clay/tools/report-structure.webp",
    title: "웹에서 바로",
    planId: "free",
    body: "설치 없이 이 브라우저와 휴대폰에서. 일정, 시간표, 복습 카드는 계속 무료예요.",
    href: "/signup",
    cta: "무료로 시작",
    quiet: false,
  },
  {
    key: "byo",
    image: "/clay/tools/presentation.webp",
    title: "PC 앱에서 내 AI로",
    planId: "own",
    body: "이미 쓰는 ChatGPT, Claude, Gemini를 연결해서 자료를 요약하고 문제를 만들어요.",
    href: "/plans#install",
    cta: "PC 앱 받기",
    quiet: false,
  },
  {
    key: "plus",
    image: "/clay/tools/assignment-chat.webp",
    title: "AI 구독 없이 어디서나",
    planId: "plus",
    body: "arch의 AI로 휴대폰에서도 요약, 질문, 문제까지. 따로 AI를 결제하지 않아도 돼요.",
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
      <div className={styles.sectionHead}>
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

      <ul className={styles.paths} aria-label="시작하는 방법">
        {PATHS.map((path) => {
          const label = planLabel(path.planId);
          return (
            <li key={path.key}>
              <Image src={path.image} alt="" width={480} height={480} sizes="180px" />
              <h3>{path.title}</h3>
              <p className={styles.pathPlan}>
                {label.name} <strong>{label.price}</strong>
              </p>
              <p>{path.body}</p>
              {label.note && <p className={styles.pathNote}>{label.note}</p>}
              <Link
                href={path.href}
                className={`${path.quiet ? clay.white : clay.clay} ${styles.pathButton}`}
              >
                {path.cta}
              </Link>
            </li>
          );
        })}
      </ul>
      <p className={styles.startMore}>
        <Link href="/plans" className={styles.textLink}>
          요금제 전체와 설치 안내 보기
          <ChevronRight size={17} aria-hidden />
        </Link>
      </p>
    </section>
  );
}
