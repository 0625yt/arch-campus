/**
 * AI account connections — "로그인만 하면 연결" 방식(OAuth)으로 붙일 공급자 목록.
 *
 * 학생은 API 키를 넣지 않는다. 공급자 버튼을 누르고 자기 계정으로 로그인하면 연결된다.
 * 공급자가 우리 앱을 승인하기 전에는 버튼을 "준비 중"으로 둔다.
 *
 * 켜는 방법: 공급자의 OAuth 로그인 경로(`loginPath`)를 구현하고, 운영 환경변수
 * `envFlag`를 "1"로 설정한다. 둘 중 하나라도 없으면 버튼은 계속 "준비 중"이다.
 */

export type AiProviderId = "openai" | "anthropic" | "google";

export interface AiProvider {
  id: AiProviderId;
  /** Product name students recognize. */
  name: string;
  company: string;
  /** Button label when the connection is available. */
  loginLabel: string;
  /** What a connected account will be used for — shown only once available. */
  description: string;
  /** Why it is not available yet — shown while the button is disabled. */
  pendingNote: string;
  /** Environment flag that turns the login button on once approved. */
  envFlag: string;
  /** Route that starts the provider's OAuth sign-in. null until implemented. */
  loginPath: string | null;
}

export const AI_PROVIDERS: readonly AiProvider[] = [
  {
    id: "openai",
    name: "ChatGPT",
    company: "OpenAI",
    loginLabel: "ChatGPT로 로그인",
    description: "ChatGPT 요금제 사용량으로 자료 요약과 문제 생성을 돌려요",
    pendingNote: "OpenAI 승인을 기다리고 있어요",
    envFlag: "AI_CONNECT_OPENAI",
    loginPath: null,
  },
  {
    id: "anthropic",
    name: "Claude",
    company: "Anthropic",
    loginLabel: "Claude로 로그인",
    description: "Claude 계정으로 요약과 질문 답변을 받아요",
    pendingNote: "웹에서는 준비 중이에요. 설치형 앱의 내 PC의 AI에서 쓸 수 있어요",
    envFlag: "AI_CONNECT_ANTHROPIC",
    loginPath: null,
  },
  {
    id: "google",
    name: "Gemini",
    company: "Google",
    loginLabel: "Gemini로 로그인",
    description: "Gemini 계정으로 요약과 문제 생성을 돌려요",
    pendingNote: "외부 앱 연결 방법을 확인하고 있어요",
    envFlag: "AI_CONNECT_GOOGLE",
    loginPath: null,
  },
];

export type AiProviderStatus = "available" | "pending";

export function aiProviderStatus(
  provider: AiProvider,
  env: Record<string, string | undefined> = process.env,
): AiProviderStatus {
  return provider.loginPath && env[provider.envFlag] === "1" ? "available" : "pending";
}
