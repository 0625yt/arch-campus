import { redirect } from "next/navigation";
import { AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { ToolHead } from "@/components/tool-form";
import { tryGetOwnerId } from "@/lib/auth";
import { listToolCourses, listToolMaterials } from "@/lib/data/tool-inputs";
import { ToolWorkbench } from "../tool-workbench";
import { type CourseOption, Wizard } from "./wizard";

export const dynamic = "force-dynamic";

export default async function ReportStructurePage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const [coursesRaw, materials] = await Promise.all([
    listToolCourses(ownerId),
    listToolMaterials(ownerId),
  ]);

  const courses: CourseOption[] = coursesRaw.map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color,
  }));

  return (
    <AppleShell width="wide">
      <AppleHeroTopBar back={{ href: "/dashboard/tools", label: "도구" }} />
      <ToolWorkbench tool="report-structure" materials={materials} ownerId={ownerId}>
        <ToolHead
          tool="report-structure"
          title="리포트 구조 설계"
          sub="글의 흐름을 잡고 Word로 이어서 써요"
        />
        <div className="fade-up">
          <Wizard courses={courses} materials={materials} ownerId={ownerId} />
        </div>
      </ToolWorkbench>
    </AppleShell>
  );
}
