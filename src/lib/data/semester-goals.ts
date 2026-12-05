import "server-only";
import type { SemesterTerm } from "@/lib/academic";
import { getAdminSupabase } from "@/lib/supabase/admin";

export interface SemesterGoal {
  targetGpa: number | null;
  targetCredits: number | null;
  reflection: string | null;
}

export async function getSemesterGoal(opts: {
  ownerId: string;
  year: number;
  term: SemesterTerm;
}): Promise<SemesterGoal> {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("semester_goals")
    .select("target_gpa, target_credits, reflection")
    .eq("owner_id", opts.ownerId)
    .eq("semester_year", opts.year)
    .eq("semester_term", opts.term)
    .maybeSingle();
  // An empty goal form after a failed read would let the next save erase the
  // stored goal and reflection, so surface the failure to the error boundary.
  if (error) throw new Error("학기 목표를 불러오지 못했어요.");
  return {
    targetGpa: data?.target_gpa ?? null,
    targetCredits: data?.target_credits ?? null,
    reflection: data?.reflection ?? null,
  };
}
