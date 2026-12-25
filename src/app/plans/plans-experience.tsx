"use client";

import { Check, ChevronRight, Download } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  ADD_ONS,
  BETA_FREE,
  type Billing,
  COMPARE_ROWS,
  formatWon,
  hasSemester,
  OWN_AI_WHERE,
  ownAiDiscount,
  PLANS,
  type Plan,
  type PlanId,
  planPrice,
  SEMESTER_MONTHS,
  semesterSaving,
} from "@/lib/plans";
import { InstallPanel } from "./install-panel";
import styles from "./plans.module.css";
import { useSignedIn } from "./use-signed-in";

type HasAi = "yes" | "no" | null;

const RECOMMENDED: PlanId = "plus";

const HINT: Record<"yes" | "no", string> = {
  yes: "AI 구독 플랜 가격으로 바꿔 보여 드려요.",
  no: "arch의 AI가 들어 있는 가격이에요. 휴대폰·아이패드·PC 어디서나 바로 써요. 먼저 무료로 써 봐도 돼요.",
};

/**
 * 순서: 지금 할 수 있는 것(웹 시작·PC 앱) → 설치 → 정식 출시 후 예정 요금 → 묻는 것.
 * 요금 카드는 순서를 바꾸지 않는다. 질문에 답하면 맞는 카드에 표시만 한다.
 */
export function PlansExperience() {
  const signedIn = useSignedIn();
  const [hasAi, setHasAi] = useState<HasAi>(null);
  const [billing, setBilling] = useState<Billing>("month");
  const recommended = hasAi ? RECOMMENDED : null;
  const ownAi = hasAi === "yes";

  return (
    <>
      <section className={styles.hero} aria-labelledby="plans-title">
        <p className={styles.kicker}>구독 및 설치</p>
        <h1 id="plans-title" className={styles.title}>
          웹에서 바로,
          <br />
          PC 앱에서는 내 AI로
        </h1>
        <p className={styles.lede}>
          일정 관리는 어디서나 무료예요. 이미 쓰는 ChatGPT·Claude·Gemini가 있으면 PC 앱에 연결해서
          자료를 요약하고 문제를 만들 수 있어요.
        </p>
        {BETA_FREE && (
          <p className={styles.beta}>
            <strong>지금은 무료 베타예요.</strong> 카드 등록 없이 모든 기능을 써 볼 수 있어요.
          </p>
        )}
        <div className={styles.heroActions}>
          <Link href={signedIn ? "/dashboard" : "/signup"} className={styles.primary}>
            {signedIn ? "내 학기 열기" : "웹에서 무료로 시작"}
            <ChevronRight size={18} aria-hidden />
          </Link>
          <a href="#install" className={styles.secondary}>
            <Download size={18} aria-hidden />
            PC 앱 받기
          </a>
        </div>
        <p className={styles.heroLinks}>
          {!signedIn && (
            <>
              계정이 있나요? <Link href="/login">로그인</Link>
              <span aria-hidden> · </span>
            </>
          )}
          <a href="#pricing">정식 출시 후 예정 요금 보기</a>
        </p>
      </section>

      <InstallPanel />

      <section id="pricing" className={styles.pricing} aria-labelledby="pricing-title">
        <h2 id="pricing-title" className={styles.sectionTitle}>
          정식 출시 후 예정 요금
        </h2>
        <p className={styles.sectionLede}>
          {BETA_FREE
            ? "지금은 모두 무료예요. 결제가 열리기 전에 미리 알려 드리고, 직접 고르기 전에는 돈이 나가지 않아요."
            : "언제든 요금제를 바꿀 수 있어요."}
        </p>

        <div className={styles.pricingTools}>
          <fieldset className={styles.helper}>
            <legend>지금 쓰는 AI 구독이 있나요?</legend>
            <div className={styles.chips}>
              {(["yes", "no"] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={hasAi === key}
                  className={styles.chip}
                  onClick={() => setHasAi(hasAi === key ? null : key)}
                >
                  {hasAi === key && <Check size={15} aria-hidden />}
                  {key === "yes" ? "있어요" : "없어요"}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className={styles.billing} aria-label="결제 주기">
            {(["month", "semester"] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={billing === key}
                className={styles.billingOption}
                onClick={() => setBilling(key)}
              >
                {key === "month" ? "매달" : `${SEMESTER_MONTHS}개월 한 번에`}
              </button>
            ))}
          </fieldset>
        </div>
        <p className={styles.answerHint} aria-live="polite">
          {hasAi ? HINT[hasAi] : ""}
        </p>
        <p className={styles.deviceNote}>{OWN_AI_WHERE}</p>

        <ul className={styles.plans}>
          {PLANS.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              billing={billing}
              ownAi={ownAi}
              recommended={plan.id === recommended}
            />
          ))}
        </ul>

        <div className={styles.compareWrap}>
          <table className={styles.compare}>
            <caption>한눈에 비교</caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">기능</span>
                </th>
                {PLANS.map((plan) => (
                  <th key={plan.id} scope="col">
                    {plan.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARE_ROWS.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  {row.values.map((value, index) => (
                    <td key={PLANS[index]?.id ?? index}>
                      <CompareValue value={value} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {ADD_ONS.length > 0 && (
          <>
            <h3 className={styles.addOnTitle}>추가 상품</h3>
            <ul className={styles.addOns}>
              {ADD_ONS.map((item) => (
                <li key={item.name}>
                  <span className={styles.addOnName}>{item.name}</span>
                  <span className={styles.addOnPrice}>{item.price}</span>
                  <span className={styles.addOnBody}>{item.body}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className={styles.footnote}>
          가격은 부가세 포함 예정 금액이에요. 4개월 요금은 결제한 날부터 4개월 동안 써요. AI 구독
          플랜은 결제할 때 직접 골라요. 내 AI로 만드는 만큼은 그 AI 회사의 요금제 한도에서 빠져요.
          과제·발표 도우미와 시험 범위 총정리는 어느 플랜이든 arch의 AI로 만들어요.
        </p>
      </section>

      <Faq />
    </>
  );
}

function CompareValue({ value }: { value: string }) {
  if (value === "O") {
    return (
      <>
        <Check size={17} aria-hidden />
        <span className="sr-only">가능</span>
      </>
    );
  }
  if (value === "—") {
    return (
      <>
        <span aria-hidden>—</span>
        <span className="sr-only">없음</span>
      </>
    );
  }
  return <>{value}</>;
}

function PlanCard({
  plan,
  billing,
  ownAi,
  recommended,
}: {
  plan: Plan;
  billing: Billing;
  ownAi: boolean;
  recommended: boolean;
}) {
  const free = plan.month === 0;
  const semester = billing === "semester" && !free && hasSemester(plan);
  const shown = planPrice(plan, ownAi);
  const other = planPrice(plan, !ownAi);
  const price = free ? "0원" : formatWon(semester ? shown.semester : shown.month);
  const per = free ? "" : semester ? `/ ${SEMESTER_MONTHS}개월` : "/ 월";
  const otherPrice = formatWon(semester ? other.semester : other.month);
  const monthOnly = billing === "semester" && !free && !hasSemester(plan);
  const extras = free ? [...plan.archAi, ...plan.ownAi] : ownAi ? plan.ownAi : plan.archAi;

  return (
    <li className={styles.plan} data-recommended={recommended ? "" : undefined}>
      {recommended && <span className={styles.badge}>맞는 요금제</span>}
      <h3 className={styles.planName}>{plan.name}</h3>
      <p className={styles.planWhere}>{plan.where}</p>
      <p className={styles.planPrice}>
        <strong>{price}</strong>
        {per && <span>{per}</span>}
      </p>
      <p className={styles.planSub}>
        {free
          ? "계속 무료"
          : monthOnly
            ? "4개월권 없이 매달 결제만 돼요"
            : semester
              ? `매달 4번보다 ${formatWon(semesterSaving(plan, ownAi))} 아껴요`
              : hasSemester(plan)
                ? `${SEMESTER_MONTHS}개월 한 번에 ${formatWon(shown.semester)}`
                : "매달 결제만 (4개월권은 출시 후)"}
      </p>
      {!free && (
        <p className={styles.planDiscount}>
          {ownAi
            ? `AI 구독 플랜 · 일반 플랜은 ${otherPrice}`
            : `AI 구독 플랜은 ${otherPrice} (월 ${formatWon(ownAiDiscount(plan))} 싸게)`}
        </p>
      )}
      <p className={styles.planFor}>
        <span>이런 학생에게 추천해요</span>
        {plan.forWho}
      </p>
      {plan.includes && <p className={styles.planIncludes}>{plan.includes}</p>}
      <ul className={styles.planFeatures}>
        {[...plan.features, ...extras].map((feature) => (
          <li key={feature}>
            <Check size={16} aria-hidden />
            {feature}
          </li>
        ))}
      </ul>
      {ownAi && !free && (
        <a href="#install" className={styles.planLink}>
          PC 앱 받기와 준비물 보기
          <ChevronRight size={16} aria-hidden />
        </a>
      )}
    </li>
  );
}

const FAQ = [
  {
    q: "결제는 언제부터 하나요?",
    a: "아직 정해지지 않았어요. 정해지면 앱과 메일로 미리 알려 드려요. 직접 요금제를 고르기 전에는 돈이 나가지 않아요.",
  },
  {
    q: "베타가 끝나면 지금 자료는 어떻게 되나요?",
    a: "따로 신청하지 않으면 무료 요금제로 이어져요. 넣어 둔 일정·자료·복습 카드는 그대로 열 수 있어요.",
  },
  {
    q: "무료로도 내 AI를 연결할 수 있나요?",
    a: "네. PC 앱에서 내 AI 연결은 무료에서도 돼요. 자료 올리기 개수는 요금제대로 세요. 플러스·맥스는 AI 구독이 있으면 PC 앱에서 내 AI로 한도 없이 만들고, 휴대폰·웹의 arch AI 한도는 절반이 되는 대신 플러스 월 3,000원, 맥스 월 6,000원 싸져요.",
  },
  {
    q: "PC 앱에서도 arch의 AI를 쓰는 기능이 있나요?",
    a: "있어요. 요약, 일반 문제, 자료 질문은 내 AI로 한도 없이 만들어요. 올린 파일 읽기, 핵심 요약, 시험지 형식, 기출 문제 가져오기, 시험 범위 총정리, 과제·발표 도우미, 서술형 채점, 녹음 받아쓰기는 arch의 AI로 하고 요금제 한도에서 빠져요. 내 AI의 하루 사용량은 그 AI 회사의 요금제를 따라요.",
  },
  {
    q: "휴대폰이나 아이패드에서도 내 AI를 쓸 수 있나요?",
    a: "내 AI는 Mac·Windows PC 앱에서만 돌아가요(내 컴퓨터의 Codex·Claude 프로그램이나 Gemini 키). 휴대폰·아이패드에서는 arch의 AI로 만들어요. 구독 플랜이면 그 한도가 절반이에요. 모자라면 언제든 일반 플랜으로 바꿀 수 있어요.",
  },
  {
    q: "AI 구독 플랜은 어떻게 고르나요?",
    a: "결제할 때 AI 구독이 있는지 골라요. 구독 플랜은 휴대폰·웹의 arch AI 한도가 절반이라 더 싸요. PC 앱에서 내 AI를 연결하면 요약·질문·문제를 한도 없이 만들 수 있어요. 언제든 일반 플랜으로 바꿀 수 있어요.",
  },
  {
    q: "휴대폰과 PC에서 같은 내용이 보이나요?",
    a: "계정에 저장한 일정·자료·복습 카드는 어느 기기에서나 같아요. PC 앱에서 내 AI로 만든 요약·문제·질문도 계정에 저장돼서 휴대폰에서 바로 이어 볼 수 있어요.",
  },
  {
    q: "학교나 도서관 PC라 설치가 안 돼요.",
    a: "관리자 권한이 없으면 설치가 막힐 수 있어요. 그럴 땐 웹에서 그대로 쓰면 돼요. 내 AI 연결만 빼고 같은 화면이에요.",
  },
  {
    q: "중간에 바꾸거나 해지할 수 있나요?",
    a: "결제가 열린 뒤에도 요금제는 언제든 바꿀 수 있어요. 해지해도 일정과 자료는 그대로 남아요.",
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
