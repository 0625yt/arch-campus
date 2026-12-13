"use client";

import { Check, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ADD_ONS,
  BETA_FREE,
  type Billing,
  formatWon,
  PLANS,
  type Plan,
  type PlanId,
  SEMESTER_MONTHS,
  semesterSaving,
} from "@/lib/plans";
import { InstallPanel } from "./install-panel";
import styles from "./plans.module.css";

type HasAi = "yes" | "no" | null;

const RECOMMENDED: Record<"yes" | "no", PlanId> = { yes: "byo", no: "plus" };

/** ?ai=yes|no from the landing question preselects the answer. */
function readAiParam(): HasAi {
  const value = new URLSearchParams(window.location.search).get("ai");
  return value === "yes" || value === "no" ? value : null;
}

function scrollToId(id: string) {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
}

export function PlansExperience() {
  const [hasAi, setHasAi] = useState<HasAi>(null);
  const [billing, setBilling] = useState<Billing>("month");

  useEffect(() => {
    setHasAi(readAiParam());
  }, []);

  const recommended = hasAi ? RECOMMENDED[hasAi] : null;
  const ordered = recommended
    ? [...PLANS.filter((p) => p.id === recommended), ...PLANS.filter((p) => p.id !== recommended)]
    : PLANS;

  function choose(answer: "yes" | "no") {
    setHasAi(answer);
    const url = new URL(window.location.href);
    url.searchParams.set("ai", answer);
    window.history.replaceState(null, "", url);
  }

  return (
    <>
      <section className={styles.hero} aria-labelledby="plans-title">
        <p className={styles.kicker}>구독 및 설치</p>
        <h1 id="plans-title" className={styles.title}>
          일정 관리는 무료,
          <br />
          AI는 편한 방법으로
        </h1>
        <p className={styles.lede}>
          이미 쓰는 AI가 있으면 PC 앱에 연결해서 싸게, 없으면 arch의 AI로 휴대폰에서도 바로 써요.
        </p>
        {BETA_FREE && (
          <p className={styles.beta}>
            지금은 베타라 모든 요금제를 무료로 써요. 결제가 시작되기 전에 미리 알려 드리고, 그때도
            직접 고르기 전에는 돈이 나가지 않아요.
          </p>
        )}

        <fieldset className={styles.question}>
          <legend className={styles.questionTitle}>
            ChatGPT·Claude·Gemini 중 지금 쓰는 AI가 있나요?
          </legend>
          <div className={styles.answers}>
            <AnswerButton
              selected={hasAi === "yes"}
              onClick={() => choose("yes")}
              title="네, 있어요"
              body="그 AI를 연결해서 더 싸게"
            />
            <AnswerButton
              selected={hasAi === "no"}
              onClick={() => choose("no")}
              title="아직 없어요"
              body="arch의 AI로 바로"
            />
          </div>
          <p className={styles.answerHint} aria-live="polite">
            {hasAi === "yes"
              ? "내 AI 연결을 추천해요. PC 설치형 앱에서 연결하고, 휴대폰에서는 결과를 봐요."
              : hasAi === "no"
                ? "플러스를 추천해요. 웹·휴대폰·PC 어디서나 바로 쓰여요. 먼저 무료로 써 봐도 돼요."
                : "고르면 맞는 요금제를 맨 앞에 보여 드려요."}
          </p>
        </fieldset>
      </section>

      <section id="pricing" className={styles.pricing} aria-labelledby="pricing-title">
        <div className={styles.pricingHead}>
          <h2 id="pricing-title" className={styles.sectionTitle}>
            요금제
          </h2>
          <fieldset className={styles.billing} aria-label="결제 주기">
            {(["month", "semester"] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={billing === key}
                className={styles.billingOption}
                onClick={() => setBilling(key)}
              >
                {key === "month" ? "매달" : `한 학기(${SEMESTER_MONTHS}개월)`}
              </button>
            ))}
          </fieldset>
        </div>

        <ul className={styles.plans}>
          {ordered.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              billing={billing}
              recommended={plan.id === recommended}
            />
          ))}
        </ul>

        <ul className={styles.addOns} aria-label="추가 옵션">
          {ADD_ONS.map((item) => (
            <li key={item.name}>
              <span className={styles.addOnName}>{item.name}</span>
              <span className={styles.addOnPrice}>{item.price}</span>
              <span className={styles.addOnBody}>{item.body}</span>
            </li>
          ))}
        </ul>
        <p className={styles.footnote}>
          가격은 부가세 포함, 결제가 열릴 때 기준이에요. 일정·시간표·복습 카드는 어느 요금제든
          제한이 없어요.
        </p>
      </section>

      <InstallPanel />

      <Faq />
    </>
  );
}

function AnswerButton({
  selected,
  onClick,
  title,
  body,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  body: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={styles.answer}
      data-selected={selected ? "" : undefined}
      onClick={onClick}
    >
      <span className={styles.answerTitle}>
        {selected && <Check size={18} aria-hidden />}
        {title}
      </span>
      <span className={styles.answerBody}>{body}</span>
    </button>
  );
}

function PlanCard({
  plan,
  billing,
  recommended,
}: {
  plan: Plan;
  billing: Billing;
  recommended: boolean;
}) {
  const free = plan.month === 0;
  const semester = billing === "semester" && !free;
  const price = free ? "0원" : formatWon(semester ? plan.semester : plan.month);
  const per = free ? "" : semester ? `/ ${SEMESTER_MONTHS}개월` : "/ 월";
  const saving = semesterSaving(plan);

  return (
    <li
      className={styles.plan}
      data-recommended={recommended ? "" : undefined}
      aria-label={recommended ? `${plan.name}, 추천` : plan.name}
    >
      {recommended && <span className={styles.badge}>추천</span>}
      <h3 className={styles.planName}>{plan.name}</h3>
      <p className={styles.planWhere}>{plan.where}</p>
      <p className={styles.planPrice}>
        <strong>{price}</strong>
        {per && <span>{per}</span>}
      </p>
      <p className={styles.planSub}>
        {free
          ? "계속 무료"
          : semester
            ? `한 달 약 ${formatWon(Math.round(plan.semester / SEMESTER_MONTHS / 100) * 100)}, 매달보다 ${saving}% 싸요`
            : BETA_FREE
              ? "베타 기간에는 무료"
              : "언제든 해지"}
      </p>
      <p className={styles.planSummary}>{plan.summary}</p>
      <ul className={styles.planFeatures}>
        {plan.features.map((feature) => (
          <li key={feature}>
            <Check size={16} aria-hidden />
            {feature}
          </li>
        ))}
      </ul>
      <PlanAction plan={plan} recommended={recommended} />
    </li>
  );
}

function PlanAction({ plan, recommended }: { plan: Plan; recommended: boolean }) {
  const className = recommended || plan.id === "byo" ? styles.planCta : styles.planCtaQuiet;
  if (plan.id === "byo") {
    return (
      <>
        <button type="button" className={className} onClick={() => scrollToId("install")}>
          설치형 앱 받기
          <ChevronRight size={17} aria-hidden />
        </button>
        <span className={styles.planNote}>계정이 없어도 앱에서 바로 만들 수 있어요</span>
      </>
    );
  }
  return (
    <>
      <Link href="/signup" className={className}>
        {plan.id === "free" ? "무료로 시작" : BETA_FREE ? "베타 기간 무료로 시작" : "플러스 시작"}
        <ChevronRight size={17} aria-hidden />
      </Link>
      <span className={styles.planNote}>
        {plan.id === "free" ? "카드 등록 없이 1분" : "웹에서 바로, 휴대폰은 홈 화면에 추가"}
      </span>
    </>
  );
}

const FAQ = [
  {
    q: "결제는 언제부터 하나요?",
    a: "지금은 베타라 무료예요. 결제가 시작되기 최소 2주 전에 앱과 메일로 알려 드리고, 직접 요금제를 고르기 전에는 돈이 나가지 않아요.",
  },
  {
    q: "무료로도 내 AI를 연결할 수 있나요?",
    a: "네. 설치형 앱에서 내 AI 연결은 무료 요금제에서도 돼요. 유료 요금제는 자료를 더 많이 정리하고 녹음을 정확하게 받아쓰는 값이에요.",
  },
  {
    q: "내 AI를 연결하면 어떤 구독이 필요해요?",
    a: "Claude는 Claude Code를 쓸 수 있는 Claude 유료 요금제, ChatGPT는 Codex를 쓸 수 있는 ChatGPT 계정, Gemini는 Google AI Studio에서 만든 API 키가 있으면 돼요. 쓰는 만큼 그 AI의 사용량에서 빠져요.",
  },
  {
    q: "휴대폰과 PC에서 같은 내용이 보이나요?",
    a: "같은 계정으로 로그인하면 일정, 자료, 복습 카드가 어디서나 같아요. 내 AI 연결만 PC 앱에서 되고, 휴대폰에서는 arch의 AI를 써요.",
  },
  {
    q: "설치할 때 경고가 떠요.",
    a: "아직 앱 서명 절차를 밟는 중이라 처음 한 번 컴퓨터가 확인을 요청해요. 위의 설치 안내 그림대로 하면 1분이면 끝나고, 다음부터는 바로 열려요.",
  },
  {
    q: "중간에 해지하거나 바꿀 수 있나요?",
    a: "결제가 열린 뒤에도 언제든 해지하고 요금제를 바꿀 수 있어요. 해지해도 일정과 자료는 그대로 남아요. 시험 패스는 자동으로 결제되지 않아요.",
  },
] as const;

function Faq() {
  return (
    <section id="faq" className={styles.faq} aria-labelledby="faq-title">
      <h2 id="faq-title" className={styles.sectionTitle}>
        자주 묻는 것
      </h2>
      <div className={styles.faqList}>
        {FAQ.map((item) => (
          <details key={item.q} className={styles.faqItem}>
            <summary>{item.q}</summary>
            <p>{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
