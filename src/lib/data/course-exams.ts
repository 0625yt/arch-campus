import "server-only";
import { CourseExamProfile, type CourseExamProfileT, emptyExamProfile } from "@/lib/course-exam";
import { hasUnreadablePdfPages } from "@/lib/parsers/content";
import { hasUsableMaterialText } from "@/lib/services/quiz";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

export class ExamStorageError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function getExamCourse(ownerId: string, courseId: string) {
  const { data, error } = await getAdminSupabase()
    .from("courses")
    .select("id, name")
    .eq("owner_id", ownerId)
    .eq("id", courseId)
    .maybeSingle();
  if (error) throw new ExamStorageError(503, "과목을 불러오지 못했어요.");
  if (!data) throw new ExamStorageError(404, "과목을 찾을 수 없어요.");
  return data;
}

export async function getExamSources(ownerId: string, courseId: string) {
  const [course, materials] = await Promise.all([
    getExamCourse(ownerId, courseId),
    getAdminSupabase()
      .from("materials")
      .select("id, title, type, full_text, page_count, mime_type")
      .eq("owner_id", ownerId)
      .eq("course_id", courseId)
      .neq("type", "exam")
      .order("title"),
  ]);
  if (materials.error) throw new ExamStorageError(503, "과목 자료를 불러오지 못했어요.");
  return {
    course,
    materials: (materials.data ?? []).map((m) => ({
      ...m,
      readable:
        hasUsableMaterialText((m.full_text ?? "").replace(/^=== Page \d+ ===$/gm, "")) &&
        !hasUnreadablePdfPages(m.full_text ?? ""),
    })),
  };
}
export async function getExamProfile(
  ownerId: string,
  courseId: string,
  examId?: string | null,
): Promise<CourseExamProfileT> {
  if (examId) {
    const { data, error } = await getAdminSupabase()
      .from("course_exam_sets")
      .select("profile, revision, name")
      .eq("owner_id", ownerId)
      .eq("course_id", courseId)
      .eq("id", examId)
      .maybeSingle();
    if (error) throw new ExamStorageError(503, "시험 설정을 불러오지 못했어요.");
    if (!data) throw new ExamStorageError(404, "선택한 시험을 찾을 수 없어요.");
    const base = await getExamProfile(ownerId, courseId);
    return CourseExamProfile.parse({
      ...(data.profile as object),
      revision: data.revision,
      examName: data.name,
      defaultRequest: base.defaultRequest,
      questionComposition: base.questionComposition,
    });
  }
  const { data, error } = await getAdminSupabase()
    .from("course_exam_profiles")
    .select("profile, revision")
    .eq("owner_id", ownerId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (error) throw new ExamStorageError(503, "시험 설정을 불러오지 못했어요.");
  if (!data) return emptyExamProfile();
  const parsed = CourseExamProfile.safeParse({
    ...(data.profile as object),
    revision: data.revision,
  });
  if (!parsed.success) throw new ExamStorageError(503, "저장된 시험 설정을 확인해주세요.");
  return parsed.data;
}
export async function saveExamProfile(
  ownerId: string,
  courseId: string,
  profile: CourseExamProfileT,
  examId?: string | null,
) {
  const checked = CourseExamProfile.parse(profile);
  if (Buffer.byteLength(JSON.stringify(checked), "utf8") > 64000)
    throw new ExamStorageError(
      413,
      "시험 설정이 너무 커요. 안내문과 추가 요청을 줄이거나 시험 범위를 나눠주세요.",
    );
  const sources = await getExamSources(ownerId, courseId);
  const ids = new Set(sources.materials.map((m) => m.id));
  if (checked.items.some((i) => i.materialIds.some((id) => !ids.has(id))))
    throw new ExamStorageError(
      400,
      "이 과목의 자료만 선택해주세요. 삭제한 자료는 선택을 해제해주세요.",
    );
  if (checked.scopeMaterialIds.some((id) => !ids.has(id)))
    throw new ExamStorageError(400, "시험 범위에는 이 과목의 자료만 연결해주세요.");
  if (checked.materialTags.some((m) => !ids.has(m.materialId)))
    throw new ExamStorageError(400, "이 과목의 자료만 주차 정보에 연결해주세요.");
  const admin = getAdminSupabase();
  if (examId) {
    const { data, error } = await admin
      .from("course_exam_sets")
      .update({
        name: checked.examName,
        profile: checked as unknown as Json,
        revision: checked.revision + 1,
      })
      .eq("id", examId)
      .eq("course_id", courseId)
      .eq("owner_id", ownerId)
      .eq("revision", checked.revision)
      .select("revision")
      .maybeSingle();
    if (error?.code === "23505")
      throw new ExamStorageError(409, "이 과목에 같은 이름의 시험이 있어요.");
    if (error) throw new ExamStorageError(503, "시험 설정을 저장하지 못했어요.");
    if (!data) throw new ExamStorageError(409, "시험 설정이 바뀌었어요. 새로고침 후 저장해주세요.");
    return getExamProfile(ownerId, courseId, examId);
  }
  const payload = {
    owner_id: ownerId,
    course_id: courseId,
    profile: checked as unknown as Json,
    revision: checked.revision + 1,
  };
  const result =
    checked.revision === 0
      ? await admin.from("course_exam_profiles").insert(payload).select("revision").single()
      : await admin
          .from("course_exam_profiles")
          .update(payload)
          .eq("owner_id", ownerId)
          .eq("course_id", courseId)
          .eq("revision", checked.revision)
          .select("revision")
          .maybeSingle();
  if (result.error?.code === "23505" || (!result.error && !result.data))
    throw new ExamStorageError(
      409,
      "다른 화면에서 설정이 바뀌었어요. 새로고침 후 다시 저장해주세요.",
    );
  if (result.error || !result.data)
    throw new ExamStorageError(503, "시험 설정을 저장하지 못했어요.");
  return { ...checked, revision: result.data.revision };
}

export async function listExamSets(ownerId: string, courseId: string) {
  await getExamSources(ownerId, courseId);
  const { data, error } = await getAdminSupabase()
    .from("course_exam_sets")
    .select("id,name,revision,updated_at")
    .eq("owner_id", ownerId)
    .eq("course_id", courseId)
    .order("updated_at", { ascending: false });
  if (error) throw new ExamStorageError(503, "시험 목록을 불러오지 못했어요.");
  return data ?? [];
}
export async function createExamSet(ownerId: string, courseId: string, name: string) {
  await getExamSources(ownerId, courseId);
  const profile = { ...emptyExamProfile(), examName: name };
  const { data, error } = await getAdminSupabase()
    .from("course_exam_sets")
    .insert({
      course_id: courseId,
      owner_id: ownerId,
      name,
      profile: profile as unknown as Json,
      revision: 1,
    })
    .select("id")
    .single();
  if (error?.code === "23505") throw new ExamStorageError(409, "같은 이름의 시험이 있어요.");
  if (error || !data) throw new ExamStorageError(503, "시험을 만들지 못했어요.");
  return data.id;
}
