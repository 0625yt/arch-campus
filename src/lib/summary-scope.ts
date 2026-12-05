export const SUMMARY_SCOPES = ["full", "core", "both"] as const;
export type SummaryScope = (typeof SUMMARY_SCOPES)[number];

export function readSummaryScope(value: unknown): SummaryScope {
  return value === "core" || value === "both" ? value : "full";
}
