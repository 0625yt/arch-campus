import Link from "next/link";
import styles from "@/components/plain.module.css";
import { AI_PROVIDERS, aiProviderStatus } from "@/lib/ai-connections";

/**
 * 설정 > AI 연결. 학생이 이미 쓰는 AI 계정에 로그인만 하면 연결되는 자리.
 * 공급자 승인 전에는 버튼이 "준비 중"으로 잠겨 있다 (src/lib/ai-connections.ts).
 */
export function AiConnections() {
  return (
    <section
      aria-labelledby="ai-connections-heading"
      className={`${styles.section} fade-up fade-up-2`}
    >
      <h2 id="ai-connections-heading" className={styles.title}>
        AI 연결
      </h2>
      <p className={styles.lead}>
        쓰고 있는 AI 계정으로 로그인만 하면 연결돼요. API 키는 필요 없어요.
      </p>
      <ul className={styles.rows}>
        {AI_PROVIDERS.map((provider) => {
          const available = aiProviderStatus(provider) === "available";
          return (
            <li key={provider.id} className={styles.row}>
              <span>
                <span className={styles.name}>{provider.name}</span>
                <span className={styles.sub}>
                  {available ? provider.description : provider.pendingNote}
                </span>
              </span>
              {available && provider.loginPath ? (
                <Link href={provider.loginPath} prefetch={false} className={styles.button}>
                  {provider.loginLabel}
                </Link>
              ) : (
                <button
                  type="button"
                  disabled
                  aria-label={`${provider.loginLabel} 준비 중`}
                  className={`${styles.value} cursor-not-allowed`}
                >
                  준비 중
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className={styles.note}>
        각 회사가 외부 앱 연결을 허용하는 대로 하나씩 열어요. 연결한 계정은 언제든 여기서 해제할 수
        있어요.
      </p>
    </section>
  );
}
