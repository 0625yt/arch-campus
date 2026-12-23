import { redirect } from "next/navigation";
import { tryGetOwnerId } from "@/lib/auth";
import { listCoursesWithMaterialCount } from "@/lib/data/materials";

export const dynamic = "force-dynamic";

/**
 * Unlinked address for trying in-app recording on a real phone before every student gets it.
 * Remove together with IN_APP_RECORDING once the check has passed.
 */
export default async function RecordCheckPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const [course] = await listCoursesWithMaterialCount({ ownerId });
  redirect(course ? `/dashboard/study/${course.id}/lectures?record=1` : "/dashboard/study");
}
