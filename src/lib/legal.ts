/** Bump when the terms or privacy policy change in a way users must agree to again. */
export const CONSENT_VERSION = "2026-12-10";
export const PRIVACY_EFFECTIVE_DATE = "2026년 12월 10일";

/** Filled by the operator. Empty values render as "지정 예정" so gaps stay visible. */
export const OPERATOR_NAME = "홍윤택";
export const PRIVACY_OFFICER_NAME = "홍윤택";
export const PRIVACY_CONTACT_EMAIL = "yt030625@archcampus.kr";

export function orPending(value: string): string {
  return value.trim() || "지정 예정";
}
