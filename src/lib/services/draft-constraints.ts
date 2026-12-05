import type { DraftOutputModeT } from "@/lib/assignment-workspace";
import type { PresentationOutputT } from "@/lib/schemas";

type RubricCheck = NonNullable<PresentationOutputT["rubricChecks"]>[number];

export function outputModeInstruction(mode: DraftOutputModeT | undefined) {
  if (mode === "outline") return "요청 결과는 구성만이다. 모든 draft를 빈 문자열로 둔다.";
  if (mode === "draft")
    return "요청 결과는 편집용 초안이다. 학생 메모와 인용으로 뒷받침할 수 있는 핵심 부분은 draft까지 작성한다.";
  return "";
}

export function verifiedRubricChecks(
  checks: RubricCheck[] | undefined,
  rubric: string | undefined,
) {
  const compact = (text: string) => text.normalize("NFC").replace(/\s+/gu, "");
  const allowed = compact(rubric ?? "");
  const seen = new Set<string>();
  return (checks ?? []).filter(({ requirement }) => {
    const excerpt = compact(requirement);
    if (!excerpt || seen.has(excerpt) || !allowed.includes(excerpt)) return false;
    seen.add(excerpt);
    return true;
  });
}

export function evidenceNotesForDraft(
  mode: DraftOutputModeT | undefined,
  parts: { draft?: string }[],
  notes: string[] | undefined,
  rubricUnverified: boolean,
) {
  return [
    ...(mode === "draft" && !parts.some((part) => part.draft)
      ? ["초안을 쓰려면 내 관점이나 관찰을 메모하고, 이를 뒷받침하는 참고 자료를 연결하세요."]
      : []),
    ...(rubricUnverified ? ["제출 전에 원래 과제 안내와 구성의 평가 기준을 대조하세요."] : []),
    ...(notes ?? []),
  ].slice(0, 8);
}

/** Preserve the model's relative weights and satisfy the requested total and item bounds. */
export function fitDraftAllocation(
  values: number[],
  target: number,
  min: number,
  max: number,
  units = 1,
) {
  const total = values.reduce((sum, value) => sum + value, 0);
  const targetUnits = Math.round(target * units);
  const minUnits = Math.ceil(min * units);
  const maxUnits = Math.floor(max * units);
  const result = values.map((value) =>
    Math.min(maxUnits, Math.max(minUnits, Math.round((value / total) * targetUnits))),
  );
  const difference = targetUnits - result.reduce((sum, value) => sum + value, 0);
  if (difference === 0) return result.map((value) => value / units);

  const direction = Math.sign(difference);
  const capacity = result.map((value) => (direction > 0 ? maxUnits - value : value - minUnits));
  let remainingCapacity = capacity.reduce((sum, value) => sum + value, 0);
  let remaining = Math.abs(difference);
  for (const [index, room] of capacity.entries()) {
    if (!remaining || !room) continue;
    const moved = Math.min(room, Math.ceil((remaining * room) / remainingCapacity));
    result[index] += moved * direction;
    remaining -= moved;
    remainingCapacity -= room;
  }
  return result.map((value) => value / units);
}
