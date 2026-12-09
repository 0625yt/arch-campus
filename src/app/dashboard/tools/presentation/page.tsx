import { redirect } from "next/navigation";
import { AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { ToolWorkbench } from "../tool-workbench";
import { type CourseOption, type MaterialOption, Wizard } from "./wizard";

export const dynamic = "force-dynamic";

export default async function PresentationWizardPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const admin = getAdminSupabase();
  const [{ data: coursesRaw }, { data: materialsRaw }] = await Promise.all([
    admin
      .from("courses")
      .select("id, name, color")
      .eq("owner_id", ownerId)
      .eq("archived", false)
      .order("name"),
    admin
      .from("materials")
      .select("id, title, type, course_id, page_count, uploaded_at")
      .eq("owner_id", ownerId)
      .not("full_text", "is", null)
      .order("uploaded_at", { ascending: false })
      .limit(80),
  ]);

  const courses: CourseOption[] = (coursesRaw ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color,
  }));
  const materials: MaterialOption[] = (materialsRaw ?? []).map((m) => ({
    id: m.id,
    title: m.title,
    type: m.type,
    courseId: m.course_id,
    pageCount: m.page_count,
  }));

  return (
    <AppleShell width="wide">
      <AppleHeroTopBar back={{ href: "/dashboard/tools", label: "도구" }} chip="발표 · PPTX" />
      <ToolWorkbench tool="presentation" materials={materials} ownerId={ownerId}>
        <header className="pt-2">
          <h1 className="text-3xl wght-700 tracking-tight text-fg sm:text-4xl">발표 준비</h1>
          <p className="mt-2 max-w-2xl break-keep text-sm leading-relaxed text-fg-muted">
            발표 시간과 슬라이드 수를 정하고, PPTX·발표자 노트·예상 질문을 확인하세요.
          </p>
        </header>
        <div className="mt-4 sm:mt-5">
          <Wizard courses={courses} materials={materials} ownerId={ownerId} />
        </div>
      </ToolWorkbench>
    </AppleShell>
  );
}
