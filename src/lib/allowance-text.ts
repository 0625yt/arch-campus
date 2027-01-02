import { kstParts } from "@/lib/kst";
import type { PlanMeter } from "@/lib/plans";

/** The client's copy of AllowanceLeft (lib/plan-quota.ts, server-only). */
export interface Allowance {
  meter: PlanMeter;
  unit: string;
  left: number;
  scope: "month" | "day";
  resetsAt: string;
}

/** One short line beside the button that spends it. */
export function allowanceText(allowance: Allowance): string {
  const { left, unit, scope } = allowance;
  if (left > 0) return `${scope === "day" ? "오늘" : "이번 달"} ${left}${unit} 남았어요`;
  if (scope === "day") return "오늘 쓸 수 있는 만큼 다 썼어요. 내일 다시 채워져요";
  const { month, day } = kstParts(allowance.resetsAt);
  return `이번 달 한도를 다 썼어요. ${month}월 ${day}일에 다시 채워져요`;
}
