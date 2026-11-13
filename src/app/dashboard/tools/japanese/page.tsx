import type { Metadata } from "next";
import { AppleShell } from "@/components/apple-shell";
import { tryGetOwnerId } from "@/lib/auth";
import { JapaneseStudio } from "./studio";

export const metadata: Metadata = {
  title: "일본어 스튜디오 · Arch Campus",
  description: "문자부터 캠퍼스 회화까지, 52주 일본어 학습 과정",
};

export default async function JapanesePage() {
  const owner = await tryGetOwnerId();
  return (
    <AppleShell width="wide" pb="tall">
      <JapaneseStudio key={owner} storageKey={`arch-campus:japanese:v1:${owner ?? "guest"}`} />
    </AppleShell>
  );
}
