import Link from "next/link";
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
    <section className="mt-5 fade-up fade-up-2" aria-labelledby="plan-usage-title">
      <div className="glass-card rounded-[18px] px-6 py-7 sm:px-8 sm:py-8">
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[12px] wght-560 text-[var(--color-apple-muted)]">
              {PLANS.find((item) => item.id === plan)?.name} 요금제
            </p>
            <h2
              id="plan-usage-title"
              className="mt-1 text-[19px] wght-650 text-[var(--color-apple-ink)]"
            >
              이번 달 남은 한도
            </h2>
          </div>
          <Link
            href="/plans"
            className="inline-flex min-h-11 shrink-0 items-center text-[13px] wght-560 text-[var(--color-apple-action)]"
          >
            요금제 보기
          </Link>
        </div>
        <ul className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {items.map((item) => {
            const left = Math.max(0, item.limit - item.used);
            const percent = Math.min(100, (item.used / item.limit) * 100);
            return (
              <li key={item.key}>
                <div className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="wght-500 text-[var(--color-apple-ink)]">{item.label}</span>
                  <span
                    className={`shrink-0 wght-560 tabular-nums ${
                      left === 0
                        ? "text-[var(--color-urgent-strong)]"
                        : "text-[var(--color-apple-muted)]"
                    }`}
                  >
                    {left === 0
                      ? "다 썼어요"
                      : `${item.limit}${item.unit} 중 ${left}${item.unit} 남음`}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--color-apple-pearl)]">
                  <div
                    className={`h-full rounded-full ${
                      left === 0 ? "bg-[var(--color-urgent)]" : "bg-[var(--color-apple-action)]"
                    }`}
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mt-5 text-[12px] leading-[1.5] wght-450 text-[var(--color-apple-muted)]">
          {month}월 {day}일에 다시 채워져요. 만들다 실패한 건 한도에서 빠지지 않아요.
        </p>
      </div>
    </section>
  );
}
