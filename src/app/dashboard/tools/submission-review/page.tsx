import { AppleHeroTopBar } from "@/components/apple-hero";
import { AppleShell } from "@/components/apple-shell";
import { SubmissionReviewForm } from "./review-form";

export default function SubmissionReviewPage() {
  return (
    <AppleShell width="wide">
      <AppleHeroTopBar back={{ href: "/dashboard/tools", label: "도구" }} />
      <header className="mb-5 mt-4">
        <h1 className="text-3xl wght-700 tracking-tight">제출 전 내 초안 점검</h1>
        <p className="mt-2 break-keep text-sm leading-relaxed text-fg-muted">
          교수님 기준과 내 문서를 대조해 빠진 조건과 검토할 원문을 확인해요.
        </p>
      </header>
      <SubmissionReviewForm />
    </AppleShell>
  );
}
