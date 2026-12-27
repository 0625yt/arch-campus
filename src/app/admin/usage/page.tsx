import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { kstMonthWindow, readMonthlyBudgetUsd } from "@/lib/ai-budget";
import { DEV_FALLBACK_USER_ID, tryGetOwnerId } from "@/lib/auth";
import { isAdminUserId } from "@/lib/auth/admin";
import { listAdminAiUsage } from "@/lib/data/admin-ai-usage";
import { getMonthlyAiUsage } from "@/lib/data/ai-usage";
import { kstDateKey } from "@/lib/kst";
import styles from "../admin.module.css";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const integer = new Intl.NumberFormat("ko-KR");
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
});

export default async function AdminUsagePage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; q?: string; page?: string; account?: string }>;
}) {
  const owner = await tryGetOwnerId();
  if (!owner || owner === DEV_FALLBACK_USER_ID || !isAdminUserId(owner)) notFound();

  const params = await searchParams;
  const month = /^20\d\d-(0[1-9]|1[0-2])$/.test(params.month ?? "")
    ? String(params.month)
    : kstDateKey(new Date()).slice(0, 7);
  const monthDate = new Date(`${month}-01T00:00:00+09:00`);
  const query = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const page = /^\d{1,6}$/.test(params.page ?? "") ? Math.max(1, Number(params.page)) : 1;
  const parsedAccount = z.uuid().safeParse(params.account);
  const account = parsedAccount.success ? parsedAccount.data : undefined;
  const [usage, details] = await Promise.all([
    listAdminAiUsage({
      month: monthDate,
      query,
      offset: (page - 1) * PAGE_SIZE,
      limit: PAGE_SIZE,
    }).catch(() => null),
    account ? getMonthlyAiUsage({ ownerId: account, now: monthDate }).catch(() => null) : null,
  ]);
  const budget = readMonthlyBudgetUsd();
  const { label } = kstMonthWindow(monthDate);

  function href(nextPage: number, nextAccount?: string) {
    const next = new URLSearchParams({ month, page: String(nextPage) });
    if (query) next.set("q", query);
    if (nextAccount) next.set("account", nextAccount);
    return `/admin/usage?${next}`;
  }

  return (
    <main className={styles.stack}>
      <header className={styles.head}>
        <div>
          <h1>AI 사용량과 비용</h1>
          <p>{label}, 한국 시간 기준으로 앱에 기록된 달러 추정 비용</p>
        </div>
      </header>
      <form
        action="/admin/usage"
        className={`${styles.card} grid items-end gap-3 sm:grid-cols-[200px_1fr_auto]`}
      >
        <label className={styles.field}>
          조회 월
          <input name="month" type="month" defaultValue={month} />
        </label>
        <label className={styles.field}>
          계정 검색
          <input
            name="q"
            type="search"
            defaultValue={query}
            maxLength={120}
            placeholder="이메일, 이름 또는 계정 ID"
          />
        </label>
        <button type="submit" className={styles.stone}>
          조회
        </button>
      </form>
      {usage ? (
        <>
          <dl className={styles.metrics}>
            {[
              ["월간 추정 비용", usd.format(usage.totals.cost_usd)],
              [
                "사용 계정",
                `${integer.format(usage.totals.active_accounts)} / ${integer.format(usage.total_accounts)}`,
              ],
              ["AI 기록 건수", integer.format(usage.totals.calls)],
              [
                "입력 / 출력 토큰",
                `${integer.format(usage.totals.input_tokens)} / ${integer.format(usage.totals.output_tokens)}`,
              ],
            ].map(([name, value]) => (
              <div key={name} className={styles.metric}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>

          {account && (
            <section aria-labelledby="account-usage" className={styles.card}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 id="account-usage" className={styles.heading}>
                    {usage.accounts.find((item) => item.id === account)?.email ?? "선택한 계정"}의
                    도구별 사용량
                  </h2>
                  <p className={`${styles.sub} break-all`}>{account}</p>
                </div>
                <Link href={href(page)} className={styles.link}>
                  상세 닫기
                </Link>
              </div>
              {details ? (
                <>
                  <p className={`${styles.title} mt-2`}>{usd.format(details.costUsd)}</p>
                  <p className={styles.facts}>
                    <span>{integer.format(details.calls)}건</span>
                    <span>캐시 읽기 {integer.format(details.cacheReadTokens)}</span>
                    <span>캐시 쓰기 {integer.format(details.cacheCreationTokens)}</span>
                  </p>
                  {details.breakdown.length ? (
                    <ul className="mt-3 divide-y divide-[var(--color-rule)]">
                      {details.breakdown.map((tool) => (
                        <li
                          key={tool.tool}
                          className="flex flex-wrap justify-between gap-2 py-2 text-sm"
                        >
                          <span>{tool.label}</span>
                          <span className={styles.facts}>
                            <span>{integer.format(tool.calls)}건</span>
                            <span>{usd.format(tool.costUsd)}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={`${styles.sub} mt-2`}>이 달의 기록이 없어요.</p>
                  )}
                </>
              ) : (
                <p role="alert" className="mt-2 text-sm text-[var(--color-urgent-strong)]">
                  계정 상세를 불러오지 못했어요.
                </p>
              )}
            </section>
          )}
          <section aria-labelledby="usage-accounts">
            <h2 id="usage-accounts" className={styles.heading}>
              계정별 사용량
            </h2>
            <p className={styles.facts}>
              <span>계정 {integer.format(usage.matching_accounts)}개</span>
              <span>계정마다 한 달 상한 {budget === null ? "없음" : usd.format(budget)}</span>
            </p>
            {usage.accounts.length ? (
              <ul className={`${styles.list} mt-3`}>
                {usage.accounts.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={href(page, item.id)}
                      aria-current={account === item.id ? "true" : undefined}
                      className={styles.row}
                      data-cols="account"
                    >
                      <div className="min-w-0">
                        <p className={styles.title}>
                          {item.display_name || item.email || "이름 없는 계정"}
                        </p>
                        <p className={`${styles.sub} break-all`}>{item.email ?? item.id}</p>
                      </div>
                      <p className={`${styles.title} tabular-nums`}>{usd.format(item.cost_usd)}</p>
                      <p className={styles.facts}>
                        <span>기록 {integer.format(item.calls)}건</span>
                        <span>입력 {integer.format(item.input_tokens)}</span>
                        <span>출력 {integer.format(item.output_tokens)}</span>
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={`${styles.sub} mt-3`}>표시할 계정이 없어요.</p>
            )}
            {(page > 1 || page * PAGE_SIZE < usage.matching_accounts) && (
              <nav aria-label="계정 페이지" className={`${styles.pages} mt-3`}>
                {page > 1 && (
                  <Link href={href(page - 1)} className={styles.plain}>
                    이전
                  </Link>
                )}
                <span>{page}쪽</span>
                {page * PAGE_SIZE < usage.matching_accounts && (
                  <Link href={href(page + 1)} className={styles.plain}>
                    다음
                  </Link>
                )}
              </nav>
            )}
          </section>
          <p className={styles.sub}>
            생성과 자료 챗 기록을 더한 값이에요. 한 작업에 모델 호출이 여러 번 들어갈 수 있어서
            공급자 청구서와 다를 수 있어요.
          </p>
        </>
      ) : (
        <p role="alert" className={styles.alert}>
          AI 사용량을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.
        </p>
      )}
    </main>
  );
}
