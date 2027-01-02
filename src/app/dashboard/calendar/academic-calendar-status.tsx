"use client";

import { GraduationCap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Modal } from "@/components/modal";
import plain from "@/components/plain.module.css";
import { UniversityPicker } from "@/components/university-picker";
import type { CalendarSubmissionEvent } from "@/lib/academic-calendar-submission";
import { kstDateKey } from "@/lib/kst";
import type { UniversityOption } from "@/lib/university";

export type AcademicCalendarInfo = {
  school: UniversityOption | null;
  years: number[];
  sourceUrl?: string | null;
  checkedAt?: string | null;
  submission?: { year: number; events: CalendarSubmissionEvent[] } | null;
};

export function AcademicCalendarStatus({
  info,
  onSchoolChange,
}: {
  info: AcademicCalendarInfo;
  onSchoolChange: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [candidate, setCandidate] = useState<UniversityOption | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const { school, years, sourceUrl, checkedAt } = info;
  async function saveSchool() {
    if (!candidate) return;
    setPending(true);
    setError("");
    try {
      const result = await fetch("/api/universities", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: candidate.id }),
      });
      if (!result.ok) throw new Error();
      setOpen(false);
      onSchoolChange();
      router.refresh();
    } catch {
      setError("학교를 저장하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <div className="mt-3 flex min-w-0 items-center gap-2 border-b border-line pb-2 text-xs sm:border-0 text-fg-muted">
        <GraduationCap size={16} aria-hidden className="shrink-0 text-[#8054b8]" />
        <p className="min-w-0 flex-1">
          {school ? (
            <>
              <strong className="font-semibold text-fg">{school.name}</strong>
              {", "}
              {years.length ? `${years.join(", ")}학년도` : "공식 학사 일정 연결 준비 중"}
              {checkedAt && (
                <span className="block sm:inline">{`, ${kstDateKey(checkedAt)} 확인`}</span>
              )}
            </>
          ) : (
            "학교를 선택하면 학사 일정을 볼 수 있어요."
          )}
        </p>
        {sourceUrl && (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 shrink-0 items-center px-1 font-semibold text-[var(--color-accent)] hover:underline"
          >
            {years.length ? "공식 일정" : "학교 홈페이지"}
          </a>
        )}
        <button
          type="button"
          className="min-h-11 shrink-0 rounded-[16px] px-2 font-semibold text-[var(--color-accent)] hover:bg-surface"
          onClick={() => {
            setCandidate(null);
            setError("");
            setOpen(true);
          }}
        >
          {school ? "학교 변경" : "학교 검색"}
        </button>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="학사 일정을 볼 학교" size="sm">
        <UniversityPicker onSelect={setCandidate} />
        {error && (
          <p role="alert" className="mt-3 text-sm text-[var(--color-urgent-strong)]">
            {error}
          </p>
        )}
        <button
          type="button"
          className={`${plain.main} mt-5 w-full`}
          disabled={!candidate || pending}
          onClick={() => void saveSchool()}
        >
          {pending ? "저장 중…" : "학교 연결하기"}
        </button>
      </Modal>
    </>
  );
}
