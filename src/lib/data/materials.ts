import "server-only";
import { z } from "zod";
import type { CourseGrade, SemesterTerm } from "@/lib/academic";
import { type CoreSummaryT, readCoreSummary } from "@/lib/core-summary";
import { restoreLectureCopies } from "@/lib/data/lecture-recordings";
import { LECTURE_MATERIAL_MIME } from "@/lib/lecture-material";
import { SummarizeOutput, type SummarizeOutputT } from "@/lib/schemas";
import type { StudyPeriod } from "@/lib/study-period";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";

/**
 * Materials DAL (Data Access Layer).
 *
 * 의도: server pages와 route handlers가 같은 입구로 자료를 읽게 한다.
 *   - owner_id 강제 — Supabase admin 클라이언트 쓰지만 항상 .eq("owner_id", ownerId)
 *   - SummarizeOutput Zod 검증 — DB의 jsonb가 schema 어긋나면 null로 떨어뜨림 (스키마 진화 대비)
 *   - 페이지 컴포넌트가 Database["public"] 직접 import 안 해도 되게 정제된 타입 제공
 *
 * 보안: admin 클라이언트는 RLS 우회하므로, 이 모듈 외부에서는 direct query 금지.
 */

type MaterialRow = Database["public"]["Tables"]["materials"]["Row"];
type CourseRow = Database["public"]["Tables"]["courses"]["Row"];

export interface MaterialDetail {
  id: string;
  title: string;
  type: MaterialRow["type"];
  pageCount: number | null;
  uploadedAt: string;
  course: { id: string; name: string; color: string | null } | null;
  summary: SummarizeOutputT | null;
  coreSummary: CoreSummaryT | null;
  summaryKeywords: string[] | null;
  lastSummarizedAt: string | null;
  mimeType: string | null;
  storagePath: string | null;
  studyPeriod?: StudyPeriod | null;
}

export interface MaterialListItem {
  id: string;
  title: string;
  type: MaterialRow["type"];
  pageCount: number | null;
  uploadedAt: string;
  hasSummary: boolean;
  courseId: string | null;
  /** The transcript of a recorded class, which opens the lecture page. */
  isLecture?: boolean;
}

export interface CourseMaterialItem extends MaterialListItem {
  period: StudyPeriod | null;
  summaryStatus: "ready" | "unread" | "processing" | "failed";
}

export interface QuizSourceMaterial {
  id: string;
  title: string;
  type: MaterialRow["type"];
  uploadedAt: string;
  courseId: string | null;
  courseName: string | null;
  courseColor: string | null;
  semesterYear: number | null;
  semesterTerm: SemesterTerm | null;
  /** 기출은 원본 파일로 추출하고, 일반 자료는 검증 가능한 본문이 있어야 생성 가능. */
  canGenerate: boolean;
}

export type CourseCategory = "semester" | "personal";

export interface CourseListItem {
  id: string;
  name: string;
  professor: string | null;
  color: string | null;
  /** courses.schedule (예: ["월 09:00-10:50", "수 09:00-10:50"]) */
  schedule: string[] | null;
  location: string | null;
  materialCount: number;
  /** 0010: 정규 강의 vs 개인 공부 (자격증·시험) */
  category: CourseCategory;
  semesterYear: number | null;
  semesterTerm: SemesterTerm | null;
  credits: number | null;
  grade: CourseGrade | null;
  targetGrade?: "A+" | "A" | "B+" | "B" | null;
}

interface MaterialDetailRaw {
  id: string;
  title: string;
  type: MaterialRow["type"];
  page_count: number | null;
  uploaded_at: string;
  summary_payload: unknown;
  summary_keywords: string[] | null;
  last_summarized_at: string | null;
  course_id: string | null;
  courses: Pick<CourseRow, "id" | "name" | "color"> | null;
  mime_type: string | null;
  storage_path: string | null;
  study_period: StudyPeriod | null;
}

interface QuizSourceRaw {
  id: string;
  title: string;
  type: MaterialRow["type"];
  uploaded_at: string;
  course_id: string | null;
  full_text: string | null;
  courses: Pick<CourseRow, "name" | "color" | "semester_year" | "semester_term"> | null;
}

export async function getMaterialDetail(opts: {
  ownerId: string;
  materialId: string;
}): Promise<MaterialDetail | null> {
  const admin = getAdminSupabase();
  const { data, error } = await admin
    .from("materials")
    .select(
      "id, title, type, page_count, uploaded_at, summary_payload, summary_keywords, last_summarized_at, course_id, mime_type, storage_path, study_period, courses(id, name, color)",
    )
    .eq("id", opts.materialId)
    .eq("owner_id", opts.ownerId)
    .maybeSingle();

  // Only a successful read may say that something does not exist.
  if (error) throw new Error("자료를 불러오지 못했어요.", { cause: error });
  if (!data) return null;
  // supabase-js 타입 추론이 join + maybeSingle()에서 `never`로 떨어지는 한계 — 명시적 캐스트
  const row = data as unknown as MaterialDetailRaw;

  return {
    id: row.id,
    title: row.title,
    type: row.type,
    pageCount: row.page_count,
    uploadedAt: row.uploaded_at,
    course: extractCourse(row.courses),
    summary: parseSummary(row.summary_payload),
    coreSummary: readCoreSummary(row.summary_payload),
    summaryKeywords: row.summary_keywords ?? null,
    lastSummarizedAt: row.last_summarized_at,
    mimeType: row.mime_type,
    storagePath: row.storage_path,
    studyPeriod: row.study_period,
  };
}

export async function listMaterialsByCourse(opts: {
  ownerId: string;
  courseId: string;
}): Promise<CourseMaterialItem[]> {
  const admin = getAdminSupabase();
  const [{ data, error }, { data: lectures }] = await Promise.all([
    admin.rpc("list_course_material_library", {
      p_owner: opts.ownerId,
      p_course: opts.courseId,
    }),
    admin
      .from("materials")
      .select("id")
      .eq("owner_id", opts.ownerId)
      .eq("course_id", opts.courseId)
      .eq("mime_type", LECTURE_MATERIAL_MIME),
  ]);
  const lectureIds = new Set(lectures?.map((row) => row.id));
  if (error) throw error;
  return (data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    type: row.type,
    pageCount: row.page_count,
    uploadedAt: row.uploaded_at,
    courseId: row.course_id,
    hasSummary: row.has_summary,
    isLecture: lectureIds.has(row.id),
    period: row.study_period,
    summaryStatus:
      row.has_summary || row.job_status === "done"
        ? "ready"
        : row.job_status === "error"
          ? "failed"
          : row.job_status === "running" || row.job_status === "pending"
            ? "processing"
            : "unread",
  }));
}

export async function listOrphanMaterials(opts: {
  ownerId: string;
  offset?: number;
  limit?: number;
}): Promise<MaterialListItem[]> {
  const admin = getAdminSupabase();
  const offset = opts.offset ?? 0;
  if (offset === 0) await restoreLectureCopies(opts.ownerId);
  const { data, error } = await admin
    .from("materials")
    .select("id, title, type, page_count, uploaded_at, summary_payload, course_id, mime_type")
    .eq("owner_id", opts.ownerId)
    .is("course_id", null)
    .neq("type", "syllabus")
    .order("uploaded_at", { ascending: false })
    .order("id")
    .range(offset, offset + (opts.limit ?? 50) - 1);

  if (error) throw new Error("자료를 불러오지 못했어요.", { cause: error });
  return data.map(toListItem);
}

/** `내 문제` 화면에서 곧바로 출제할 수 있는 최근 자료 목록. */
export async function listQuizSourceMaterials(opts: {
  ownerId: string;
  courseId?: string | null;
  ids?: string[];
  limit?: number;
}): Promise<QuizSourceMaterial[]> {
  const admin = getAdminSupabase();
  if (opts.ids?.length === 0) return [];
  let query = admin
    .from("materials")
    .select(
      "id, title, type, uploaded_at, course_id, full_text, courses(name, color, semester_year, semester_term)",
    )
    .eq("owner_id", opts.ownerId)
    .order("uploaded_at", { ascending: false })
    .limit(opts.limit ?? 100);
  if (opts.courseId !== undefined)
    query =
      opts.courseId === null ? query.is("course_id", null) : query.eq("course_id", opts.courseId);
  query = opts.ids ? query.in("id", opts.ids) : query.neq("type", "syllabus");
  const { data, error } = await query;

  if (error) throw new Error("자료를 불러오지 못했어요.", { cause: error });

  return (data as unknown as QuizSourceRaw[]).map((row) => ({
    id: row.id,
    title: row.title,
    type: row.type,
    uploadedAt: row.uploaded_at,
    courseId: row.course_id,
    courseName: row.courses?.name ?? null,
    courseColor: row.courses?.color ?? null,
    semesterYear: row.courses?.semester_year ?? null,
    semesterTerm: row.courses?.semester_term ?? null,
    canGenerate: row.type === "exam" || hasReadableQuizText(row.full_text),
  }));
}

export async function getCourseByRouteKey(opts: { ownerId: string; key: string }): Promise<{
  id: string;
  name: string;
  professor: string | null;
  color: string | null;
  schedule: string[] | null;
  location: string | null;
  termStart: string | null;
  termEnd: string | null;
  category: CourseCategory;
  semesterYear: number | null;
  semesterTerm: SemesterTerm | null;
  materials: CourseMaterialItem[];
} | null> {
  const admin = getAdminSupabase();
  const baseQuery = admin
    .from("courses")
    .select(
      "id, name, professor, color, schedule, location, term_start, term_end, category, semester_year, semester_term",
    )
    .eq("owner_id", opts.ownerId)
    .eq("archived", false);
  const isId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    opts.key,
  );
  const { data: course, error } = await (isId
    ? baseQuery.eq("id", opts.key).maybeSingle()
    : baseQuery
        .eq("name", opts.key)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle());
  if (error) throw new Error("과목을 불러오지 못했어요.", { cause: error });
  if (!course) return null;

  const materials = await listMaterialsByCourse({ ownerId: opts.ownerId, courseId: course.id });

  return {
    id: course.id,
    name: course.name,
    professor: course.professor,
    color: course.color,
    schedule: (course.schedule as string[] | null) ?? null,
    location: course.location,
    termStart: course.term_start,
    termEnd: course.term_end,
    category: course.category,
    semesterYear: course.semester_year,
    semesterTerm: course.semester_term,
    materials,
  };
}

export async function listCoursesWithMaterialCount(opts: {
  ownerId: string;
}): Promise<CourseListItem[]> {
  const admin = getAdminSupabase();
  const { data: courses, error } = await admin
    .from("courses")
    .select(
      "id, name, professor, color, category, schedule, location, semester_year, semester_term, credits, grade, target_grade",
    )
    .eq("owner_id", opts.ownerId)
    .eq("archived", false)
    .order("created_at", { ascending: true });

  if (error) throw new Error("과목을 불러오지 못했어요.", { cause: error });

  const ids = courses.map((c) => c.id);
  if (ids.length === 0) {
    return courses.map((c) => ({
      id: c.id,
      name: c.name,
      professor: c.professor,
      color: c.color,
      schedule: (c.schedule as string[] | null) ?? null,
      location: c.location,
      materialCount: 0,
      category: (c.category ?? "semester") as CourseCategory,
      semesterYear: c.semester_year,
      semesterTerm: c.semester_term as SemesterTerm | null,
      credits: c.credits,
      grade: c.grade as CourseGrade | null,
      targetGrade: c.target_grade,
    }));
  }

  // 과목별 자료 개수 한번에
  const { data: counts, error: countError } = await admin
    .from("materials")
    .select("course_id")
    .eq("owner_id", opts.ownerId)
    .neq("type", "syllabus")
    .in("course_id", ids);
  if (countError) throw new Error("자료 수를 불러오지 못했어요.", { cause: countError });

  const tally = new Map<string, number>();
  for (const row of counts) {
    if (!row.course_id) continue;
    tally.set(row.course_id, (tally.get(row.course_id) ?? 0) + 1);
  }

  return courses.map((c) => ({
    id: c.id,
    name: c.name,
    professor: c.professor,
    color: c.color,
    schedule: (c.schedule as string[] | null) ?? null,
    location: c.location,
    materialCount: tally.get(c.id) ?? 0,
    category: (c.category ?? "semester") as CourseCategory,
    semesterYear: c.semester_year,
    semesterTerm: c.semester_term as SemesterTerm | null,
    credits: c.credits,
    grade: c.grade as CourseGrade | null,
    targetGrade: c.target_grade,
  }));
}

/**
 * 공부 탭 그룹화 결과 — 정규 강의와 개인 공부를 분리해 다른 섹션으로 그릴 때.
 */
export interface CoursesGrouped {
  semester: CourseListItem[];
  personal: CourseListItem[];
}

export async function listCoursesGrouped(opts: { ownerId: string }): Promise<CoursesGrouped> {
  const all = await listCoursesWithMaterialCount(opts);
  return {
    semester: all.filter((c) => c.category === "semester"),
    personal: all.filter((c) => c.category === "personal"),
  };
}

// ─── 내부 헬퍼 ─────────────────────────

function toListItem(row: {
  id: string;
  title: string;
  type: MaterialRow["type"];
  page_count: number | null;
  uploaded_at: string;
  summary_payload: unknown;
  course_id: string | null;
  mime_type?: string | null;
}): MaterialListItem {
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    pageCount: row.page_count,
    uploadedAt: row.uploaded_at,
    hasSummary: row.summary_payload !== null && typeof row.summary_payload === "object",
    courseId: row.course_id,
    isLecture: row.mime_type === LECTURE_MATERIAL_MIME,
  };
}

function extractCourse(
  raw: Pick<CourseRow, "id" | "name" | "color"> | null,
): MaterialDetail["course"] {
  if (!raw) return null;
  return { id: raw.id, name: raw.name, color: raw.color };
}

function parseSummary(raw: unknown): SummarizeOutputT | null {
  if (!raw || typeof raw !== "object") return null;
  const result = SummarizeOutput.safeParse(raw);
  return result.success ? result.data : null;
}

function hasReadableQuizText(text: string | null): boolean {
  const trimmed = text?.trim() ?? "";
  if (!trimmed || /^\[(?:자동 추출 실패|본문 자동 추출 실패)/u.test(trimmed)) return false;
  return trimmed.replace(/[\s\p{P}\p{S}]/gu, "").length >= 40;
}

// 스키마 진화 추적용 — 향후 generations 테이블 직접 조회로 폴백할 때
export const _internal = { parseSummary, ZodSummarize: z.object({}) };
