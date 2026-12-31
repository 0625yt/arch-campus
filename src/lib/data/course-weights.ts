import "server-only";
import { logServerError } from "@/lib/server-log";
import { getAdminSupabase } from "@/lib/supabase/admin";

export interface CourseWeight {
  name: string;
  weight: number;
}

/** Grading weights found on each course's calendar events. Only prefills, so a failure is empty. */
export async function listCourseWeights(opts: {
  ownerId: string;
  courseIds: string[];
}): Promise<Map<string, CourseWeight[]>> {
  const result = new Map<string, CourseWeight[]>();
  if (opts.courseIds.length === 0) return result;
  try {
    const { data, error } = await getAdminSupabase()
      .from("events")
      .select("course_id, title, weight_percent")
      .eq("owner_id", opts.ownerId)
      .in("course_id", opts.courseIds)
      .gt("weight_percent", 0)
      .order("starts_at", { ascending: true });
    if (error) throw error;
    for (const { course_id, title, weight_percent } of data ?? []) {
      if (!course_id || !weight_percent) continue;
      const list = result.get(course_id) ?? [];
      const item = { name: title, weight: Number(weight_percent) };
      if (list.length >= 10 || list.some((v) => v.name === item.name && v.weight === item.weight)) {
        continue;
      }
      result.set(course_id, [...list, item]);
    }
    return result;
  } catch (cause) {
    logServerError("[grades] course weights query failed", cause);
    return new Map();
  }
}
