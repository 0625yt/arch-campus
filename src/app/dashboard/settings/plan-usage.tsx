import Link from "next/link";
import styles from "@/components/plain.module.css";
import { kstParts } from "@/lib/kst";
import { PLANS, type PlanId } from "@/lib/plans";

export interface PlanUsageItem {
  key: string;
  label: string;
  used: number;
  limit: number;
  unit: string;
}

/** What is left of this month's plan allowance. Shown once plan limits are enforced. */
export function PlanUsage({
  plan,
  resetsAt,
  items,
}: {
  plan: PlanId;
  resetsAt: string;
  items: PlanUsageItem[];
}) {
  const { month, day } = kstParts(resetsAt);
  return (
    <section className={`${styles.section} fade-up fade-up-2`} aria-labelledby="plan-usage-title">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="plan-usage-title" className={styles.title}>
            이번 달 남은 한도
          </h2>
          <p className={styles.lead}>{PLANS.find((item) => item.id === plan)?.name} 요금제</p>
        </div>
        <Link href="/plans" className={styles.button}>
          요금제 보기
        </Link>
      </div>
      <ul className="mt-5 grid gap-x-10 gap-y-5 sm:grid-cols-2">
        {items.map((item) => {
          const left = Math.max(0, item.limit - item.used);
          return (
            <li key={item.key}>
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <span className={styles.name}>{item.label}</span>
                <span className={styles.value} data-full={left === 0 || undefined}>
                  {left === 0
                    ? "다 썼어요"
                    : `${item.limit}${item.unit} 중 ${left}${item.unit} 남음`}
                </span>
              </div>
              <div className={styles.meter} data-full={left === 0 || undefined}>
                <span style={{ width: `${Math.min(100, (item.used / item.limit) * 100)}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      <p className={styles.note}>
        {month}월 {day}일에 다시 채워져요. 만들다 실패한 건 한도에서 빠지지 않아요.
      </p>
    </section>
  );
}
