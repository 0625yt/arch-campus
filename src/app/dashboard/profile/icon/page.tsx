import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { tryGetOwnerId } from "@/lib/auth";
import { getPal } from "@/lib/data/pal";
import { DEFAULT_PAL } from "@/lib/pal";
import type { IconDevice } from "./icon-guide";
import { IconView } from "./icon-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "앱 아이콘" };

function deviceOf(agent: string): IconDevice {
  if (/iPhone|iPad|iPod/.test(agent)) return "ios";
  return /Android/.test(agent) ? "android" : "pc";
}

export default async function PalIconPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");
  const pal = (await getPal(ownerId)) ?? DEFAULT_PAL;
  const device = deviceOf((await headers()).get("user-agent") ?? "");
  return <IconView pal={pal} device={device} />;
}
