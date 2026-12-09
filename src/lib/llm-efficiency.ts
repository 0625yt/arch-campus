import { createHash } from "node:crypto";
import { LRUCache } from "lru-cache";
import { countTokens } from "./tokens";

// Billing failures can also arrive as HTTP 429. Let the app classify the first response.
export const LLM_MAX_RETRIES = 0;
const MAX_INPUT_TOKENS = 128_000;
const MAX_OUTPUT_TOKENS = 32_000;
const MAX_CHAT_HISTORY_TOKENS = 8_000;
const blockedProviders = new LRUCache<string, { until: number; billing?: BillingIssue }>({
  max: 32,
});

export class AiCallsDisabledError extends Error {
  constructor() {
    super("유료 AI 호출이 비활성화되어 있어요.");
  }
}
export class ProviderCooldownError extends Error {
  constructor(public readonly retryAfterSec: number) {
    super("AI 연결 서비스를 일시적으로 사용할 수 없어요. 잠시 후 다시 시도해주세요.");
  }
}

type BillingIssue = "credits" | "account";

export class ProviderBillingError extends Error {
  /** For the operator (logs, admin screens): which provider and what to fix. */
  public readonly operatorMessage: string;

  constructor(
    vendor: Vendor,
    public readonly issue: BillingIssue,
  ) {
    // `message` reaches students through every AI route. A student cannot top up our API
    // account, so it says only that the service, not they, needs to act.
    super("지금은 서비스 사정으로 AI 기능을 잠시 쓸 수 없어요. 조금 뒤 다시 시도해주세요.");
    const provider = vendor === "google" ? "Gemini" : "Claude";
    this.operatorMessage =
      issue === "credits"
        ? `${provider} API 크레딧이 부족해 작업을 중단했어요. 충전 후 다시 시도해주세요.`
        : `${provider} API 결제 계정 문제로 작업을 중단했어요. 결제 상태를 확인한 후 다시 시도해주세요.`;
    this.name = "ProviderBillingError";
  }
}

export function assertAiCallsEnabled(): void {
  if (process.env.AI_PAID_CALLS_DISABLED === "1") throw new AiCallsDisabledError();
}

/** Reject oversized input; never silently remove study content or verification rules. */
export function assertInputTokenBudget(parts: string[]): void {
  // Provider tokenizers differ. Include headroom for framing and response schema.
  const estimated =
    Math.ceil(parts.reduce((sum, text) => sum + countTokens(text), 0) * 1.25) + 1024;
  if (estimated > tokenLimit(process.env.AI_MAX_INPUT_TOKENS, MAX_INPUT_TOKENS))
    throw new Error(
      "한 번에 처리할 자료가 너무 길어요. 자료 범위를 줄이거나 나누어 다시 시도해주세요.",
    );
}

function tokenLimit(raw: string | undefined, ceiling: number): number {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? Math.min(value, ceiling) : ceiling;
}

/** Central output limit shared by normal, vision, fallback and streaming calls. */
export function limitOutputTokens(requested: number): number {
  if (!Number.isSafeInteger(requested) || requested < 1) {
    throw new RangeError("출력 토큰 수는 양의 정수여야 해요.");
  }
  return Math.min(requested, tokenLimit(process.env.AI_MAX_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS));
}

export function recentChatHistory<T extends { role: "user" | "assistant"; content: string }>(
  history: T[],
): T[] {
  let remaining = tokenLimit(process.env.AI_MAX_CHAT_HISTORY_TOKENS, MAX_CHAT_HISTORY_TOKENS);
  let start = history.length;
  while (start > 0) {
    const tokens = countTokens(history[start - 1].content) + 16;
    if (tokens > remaining) break;
    remaining -= tokens;
    start--;
  }
  if (start > 0 && history[start]?.role === "assistant") start++;
  return history.slice(start);
}

type Vendor = "anthropic" | "google";
function providerKey(vendor: Vendor): string {
  const credential =
    vendor === "anthropic"
      ? process.env.ANTHROPIC_API_KEY
      : process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  return createHash("sha256")
    .update(`${vendor}:${credential ?? ""}`)
    .digest("hex");
}

export function assertProviderAvailable(vendor: Vendor): void {
  assertAiCallsEnabled();
  const blocked = blockedProviders.get(providerKey(vendor));
  if (blocked && blocked.until > Date.now()) {
    if (blocked.billing) throw new ProviderBillingError(vendor, blocked.billing);
    throw new ProviderCooldownError(Math.ceil((blocked.until - Date.now()) / 1000));
  }
}

export function noteProviderFailure(vendor: Vendor, error: unknown): ProviderBillingError | null {
  if (error instanceof ProviderBillingError) return error;
  const e = error as {
    statusCode?: number;
    message?: string;
    data?: { error?: { message?: string } };
  };
  // Match provider status, not text embedded in malformed model output/source documents.
  const status = e?.statusCode;
  if (status === 400 || status === 402 || status === 403 || status === 429) {
    const message = e.data?.error?.message ?? e.message ?? "";
    let billing: BillingIssue | undefined;
    if (
      /credit balance is too low|pre(?:pay(?:ment)?|paid) credits are depleted|insufficient.{0,20}credit/iu.test(
        message,
      )
    )
      billing = "credits";
    else if (
      status === 402 ||
      /outstanding balance|billing account.{0,65}(?:suspended|disabled|closed|inactive|not active)|billing (?:is |has been )?(?:disabled|not enabled)|payment (?:was declined|method.{0,30}(?:invalid|declined|expired))/iu.test(
        message,
      )
    )
      billing = "account";
    if (billing) {
      const duration = 60_000;
      blockedProviders.set(
        providerKey(vendor),
        { until: Date.now() + duration, billing },
        { ttl: duration },
      );
      const billingError = new ProviderBillingError(vendor, billing);
      console.error(`[ai-billing] ${billingError.operatorMessage}`);
      return billingError;
    }
  }
  if (status === 401 || status === 403) {
    const duration = 300_000;
    blockedProviders.set(providerKey(vendor), { until: Date.now() + duration }, { ttl: duration });
  }
  return null;
}

/** Process-local backoff for confirmed account failures, shared across tools/models. */
export async function withProviderCooldown<T>(vendor: Vendor, call: () => Promise<T>): Promise<T> {
  assertProviderAvailable(vendor);
  try {
    return await call();
  } catch (error) {
    throw noteProviderFailure(vendor, error) ?? error;
  }
}
