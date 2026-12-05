import { Link2 } from "lucide-react";
import Link from "next/link";
import { AI_PROVIDERS, aiProviderStatus } from "@/lib/ai-connections";

/**
 * 설정 > AI 연결. 학생이 이미 쓰는 AI 계정에 로그인만 하면 연결되는 자리.
 * 공급자 승인 전에는 버튼이 "준비 중"으로 잠겨 있다 (src/lib/ai-connections.ts).
 */
export function AiConnections() {
  return (
    <section aria-labelledby="ai-connections-heading" className="mt-5 fade-up fade-up-2">
      <div className="glass-card overflow-hidden rounded-[18px] px-6 py-7 sm:px-8 sm:py-8">
        <div className="flex min-w-0 items-start gap-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#f1efff] text-[#5b4fc4] [html[data-theme=dark]_&]:bg-[#2a2840] [html[data-theme=dark]_&]:text-[#b9b0ff]">
            <Link2 aria-hidden size={19} strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <h2
              id="ai-connections-heading"
              className="text-[19px] wght-650 text-[var(--color-apple-ink)]"
            >
              AI 연결
            </h2>
            <p className="mt-1.5 text-[12.5px] leading-[1.55] wght-450 text-[var(--color-apple-muted)]">
              쓰고 있는 AI 계정으로 로그인만 하면 연결돼요. API 키는 필요 없어요.
            </p>
          </div>
        </div>

        <ul className="mt-6 divide-y divide-[var(--color-line)] border-y border-[var(--color-line)]">
          {AI_PROVIDERS.map((provider) => {
            const available = aiProviderStatus(provider) === "available";
            return (
              <li key={provider.id} className="flex flex-wrap items-center gap-x-3.5 gap-y-3 py-4">
                <span
                  aria-hidden
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--color-apple-pearl)] text-[15px] wght-700 text-[var(--color-apple-ink)]"
                >
                  {provider.name.slice(0, 1)}
                </span>
                <div className="min-w-[10rem] flex-1">
                  <p className="wrap-break-word text-[14.5px] wght-650 text-[var(--color-apple-ink)]">
                    <span>{provider.name}</span>
                    <span className="ml-1.5 inline-block text-[11.5px] wght-450 text-[var(--color-apple-muted)]">
                      {provider.company}
                    </span>
                  </p>
                  <p className="mt-0.5 text-[12px] leading-[1.5] wght-450 text-[var(--color-apple-muted)]">
                    {available ? provider.description : provider.pendingNote}
                  </p>
                </div>
                {available && provider.loginPath ? (
                  <Link
                    href={provider.loginPath}
                    prefetch={false}
                    className="inline-flex min-h-10 shrink-0 items-center rounded-full bg-accent px-4 text-[13px] wght-620 text-on-accent hover:opacity-90"
                  >
                    {provider.loginLabel}
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled
                    aria-label={`${provider.loginLabel} 준비 중`}
                    className="inline-flex min-h-10 shrink-0 cursor-not-allowed items-center rounded-full border border-line px-4 text-[13px] wght-560 text-[var(--color-apple-muted)]"
                  >
                    준비 중
                  </button>
                )}
              </li>
            );
          })}
        </ul>

        <p className="mt-4 text-[11px] leading-[1.55] wght-450 text-[var(--color-apple-muted)]">
          각 회사가 외부 앱 연결을 허용하는 대로 하나씩 열어요. 연결한 계정은 언제든 여기서 해제할
          수 있어요.
        </p>
      </div>
    </section>
  );
}
