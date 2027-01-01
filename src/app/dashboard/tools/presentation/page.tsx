import { redirect } from "next/navigation";
import { AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { ToolHead } from "@/components/tool-form";
import { tryGetOwnerId } from "@/lib/auth";
import { listToolCourses, listToolMaterials } from "@/lib/data/tool-inputs";
import { ToolWorkbench } from "../tool-workbench";
import { type CourseOption, Wizard } from "./wizard";

export const dynamic = "force-dynamic";

export default async function PresentationWizardPage() {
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
      <ToolWorkbench tool="presentation" materials={materials} ownerId={ownerId}>
        <ToolHead
          tool="presentation"
          title="발표자료 구조화"
          sub="슬라이드, 발표자 노트, 예상 질문을 준비해요"
        />
        <div className="fade-up">
          <Wizard courses={courses} materials={materials} ownerId={ownerId} />
        </div>
      </ToolWorkbench>
    </AppleShell>
  );
}
