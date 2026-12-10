import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { kstMonthWindow, readMonthlyBudgetUsd } from "@/lib/ai-budget";
import { DEV_FALLBACK_USER_ID, tryGetOwnerId } from "@/lib/auth";
import { isAdminUserId } from "@/lib/auth/admin";
import { listAdminAiUsage } from "@/lib/data/admin-ai-usage";
import { getMonthlyAiUsage } from "@/lib/data/ai-usage";
import { kstDateKey } from "@/lib/kst";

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
    <main className="space-y-6 text-fg">
      <header>
        <h1 className="text-2xl font-semibold sm:text-3xl">AI 사용량과 비용</h1>
        <p className="mt-1.5 text-sm text-fg-muted">
          {label} · 한국 시간 기준 · 앱에 기록된 USD 추정 비용
        </p>
      </header>
      <form action="/admin/usage" className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm font-medium">
          조회 월
          <input
            name="month"
            type="month"
            defaultValue={month}
            className="min-h-11 rounded-lg border border-line bg-surface px-3 text-base"
          />
        </label>
        <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium sm:max-w-sm">
          계정 검색
          <input
            name="q"
            type="search"
            defaultValue={query}
            maxLength={120}
            placeholder="이메일, 이름 또는 계정 ID"
            className="min-h-11 min-w-0 rounded-lg border border-line bg-surface px-3 text-base"
          />
        </label>
        <button
          type="submit"
          className="min-h-11 rounded-lg bg-[var(--color-apple-action)] px-4 text-sm font-semibold text-on-accent"
        >
          조회
        </button>
      </form>
      {usage ? (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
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
              <div
                key={name}
                className="min-w-0 rounded-xl border border-line bg-surface p-3 sm:p-4"
              >
                <dt className="text-xs text-fg-muted">{name}</dt>
                <dd className="mt-1.5 break-words text-lg font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          {account && (
            <section
              aria-labelledby="account-usage"
              className="rounded-xl border border-line bg-surface p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 id="account-usage" className="font-semibold">
                    {usage.accounts.find((item) => item.id === account)?.email ?? "선택한 계정"}의
                    도구별 사용량
                  </h2>
                  <p className="break-all text-xs text-fg-muted">{account}</p>
                </div>
                <Link
                  href={href(page)}
                  className="inline-flex min-h-11 items-center px-2 text-sm text-[var(--color-apple-action)]"
                >
                  상세 닫기
                </Link>
              </div>
              {details ? (
                <>
                  <p className="mt-2 text-sm font-semibold">
                    {usd.format(details.costUsd)} · {integer.format(details.calls)}건
                  </p>
                  <p className="mt-1 text-sm text-fg-muted">
                    캐시 읽기 {integer.format(details.cacheReadTokens)} · 캐시 쓰기{" "}
                    {integer.format(details.cacheCreationTokens)}
                  </p>
                  {details.breakdown.length ? (
                    <ul className="mt-3 divide-y divide-line">
                      {details.breakdown.map((tool) => (
                        <li
                          key={tool.tool}
                          className="flex flex-wrap justify-between gap-2 py-2 text-sm"
                        >
                          <span>{tool.label}</span>
                          <span className="tabular-nums">
                            {integer.format(tool.calls)}건 · {usd.format(tool.costUsd)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-fg-muted">이 달의 기록이 없어요.</p>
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
            <h2 id="usage-accounts" className="text-lg font-semibold">
              계정별 사용량
            </h2>
            <p className="mt-1 text-sm text-fg-muted">
              {integer.format(usage.matching_accounts)}개 계정 · 현재 계정당 월 비용 상한{" "}
              {budget === null ? "미설정" : usd.format(budget)}
            </p>
            {usage.accounts.length ? (
              <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
                {usage.accounts.map((item) => (
                  <li key={item.id}>
                    <Link
                      href={href(page, item.id)}
                      aria-current={account === item.id ? "true" : undefined}
                      className="grid min-w-0 gap-2 px-4 py-3 hover:bg-surface-strong sm:grid-cols-[minmax(12rem,1.6fr)_0.8fr_1fr_1fr] sm:items-center sm:gap-3"
                    >
                      <div className="min-w-0">
                        <p className="break-words font-medium">
                          {item.display_name || item.email || "이름 없는 계정"}
                        </p>
                        <p className="break-all text-xs text-fg-muted">{item.email ?? item.id}</p>
                      </div>
                      <p className="text-sm font-semibold tabular-nums">
                        {usd.format(item.cost_usd)}
                      </p>
                      <p className="text-xs text-fg-muted">기록 {integer.format(item.calls)}건</p>
                      <p className="text-xs tabular-nums text-fg-muted">
                        입력 {integer.format(item.input_tokens)} · 출력{" "}
                        {integer.format(item.output_tokens)}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-fg-muted">표시할 계정이 없어요.</p>
            )}
            {(page > 1 || page * PAGE_SIZE < usage.matching_accounts) && (
              <nav aria-label="계정 페이지" className="mt-3 flex gap-2 text-sm">
                {page > 1 && (
                  <Link
                    href={href(page - 1)}
                    className="inline-flex min-h-11 items-center rounded-lg border border-line px-3"
                  >
                    이전
                  </Link>
                )}
                <span className="self-center px-2">{page}쪽</span>
                {page * PAGE_SIZE < usage.matching_accounts && (
                  <Link
                    href={href(page + 1)}
                    className="inline-flex min-h-11 items-center rounded-lg border border-line px-3"
                  >
                    다음
                  </Link>
                )}
              </nav>
            )}
          </section>
          <p className="text-xs leading-relaxed text-fg-muted">
            생성·자료 챗 기록을 합산합니다. 여러 모델 호출이 한 작업에 포함될 수 있으며 공급자
            청구서와 차이가 날 수 있어요.
          </p>
        </>
      ) : (
        <p role="alert" className="rounded-xl border border-line bg-surface p-4 text-sm">
          AI 사용량을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.
        </p>
      )}
    </main>
  );
}
