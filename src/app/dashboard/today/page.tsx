import { redirect } from "next/navigation";
import { tryGetOwnerId } from "@/lib/auth";
import { getTodayPriorities } from "@/lib/data/semester-safety";
import { TodayOverview } from "./today-overview";

export const dynamic = "force-dynamic";

export default async function TodayPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const today = await getTodayPriorities(ownerId);
  return <TodayOverview {...today} />;
}
