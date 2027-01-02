import "server-only";
import { getAdminSupabase } from "@/lib/supabase/admin";

/**
 * Courses and materials a tool screen offers as input.
 * A failed read throws, so the dashboard error screen with its retry shows up
 * instead of a tool that claims the student has no materials.
 */
export async function listToolCourses(ownerId: string) {
  const { data, error } = await getAdminSupabase()
    .from("courses")
    .select("id, name, color, semester_year, semester_term")
    .eq("owner_id", ownerId)
    .eq("archived", false)
    .order("name");
  if (error) throw new Error("과목을 불러오지 못했어요.", { cause: error });
  return data;
}

/** `withTextOnly` leaves out materials whose text could not be read. */
export async function listToolMaterials(ownerId: string, { withTextOnly = true } = {}) {
  const query = getAdminSupabase()
    .from("materials")
    .select("id, title, type, course_id, page_count")
    .eq("owner_id", ownerId);
  if (withTextOnly) query.not("full_text", "is", null);
  const { data, error } = await query.order("uploaded_at", { ascending: false }).limit(80);
  if (error) throw new Error("자료를 불러오지 못했어요.", { cause: error });
  return data.map((m) => ({
    id: m.id,
    title: m.title,
    type: m.type,
    courseId: m.course_id,
    pageCount: m.page_count,
  }));
}
