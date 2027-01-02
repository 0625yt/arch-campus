"use client";

import { ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ask } from "@/components/ask";
import { BackLink, PageHeader } from "@/components/page-header";
import plain from "@/components/plain.module.css";
import type { SemesterTerm } from "@/lib/academic";
import { clientErrorMessage } from "@/lib/client-error";
import { SyllabusImportFlow } from "./syllabus-import-flow";
import { TimetableImportFlow } from "./timetable-import-flow";

type Kind = "timetable" | "syllabus";
type ResetScope = "timetable" | "syllabus";

const TABS: { id: Kind; label: string; hint: string }[] = [
  {
    id: "timetable",
    label: "시간표",
    hint: "한 학기 듣는 강의 한 번에",
  },
  {
    id: "syllabus",
    label: "강의계획서",
    hint: "시험, 과제, 발표",
  },
];

export function ImportTabs({
  initialKind,
  existingCourseCount,
  termCourseCount,
  termLabel,
  defaultPeriodSchedule,
  defaultTerm,
  ownerId,
}: {
  initialKind: Kind;
  existingCourseCount: number;
  termCourseCount: number;
  termLabel: string;
  defaultPeriodSchedule: string;
  defaultTerm: { year: number; term: SemesterTerm } | null;
  ownerId?: string;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>(initialKind);
  const [resetting, setResetting] = useState<ResetScope | null>(null);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  async function resetImportedData(scope: ResetScope) {
    const ok = await ask({
      title: scope === "timetable" ? "수업 일정을 지울까요?" : "강의계획서 일정을 지울까요?",
      description: "캘린더에 들어간 일정만 지워요. 과목과 올린 파일은 그대로 남아요.",
      confirmLabel: "지우기",
      destructive: true,
    });
    if (!ok) return;

    setResetting(scope);
    setResetMessage(null);
    try {
      const res = await fetch("/api/calendar/imports/reset", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scope }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        deletedEvents?: number;
        updatedCourses?: number;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setResetMessage(json.error ?? "지우지 못했어요.");
        return;
      }
      setResetMessage(`일정 ${json.deletedEvents ?? 0}개를 지웠어요.`);
      router.refresh();
    } catch (e) {
      setResetMessage(clientErrorMessage(e, "지우지 못했어요."));
    } finally {
      setResetting(null);
    }
  }

  return (
    <>
      <Header termCourseCount={termCourseCount} termLabel={termLabel} />

      <div className="mt-6 fade-up fade-up-2 sm:mt-8">
        <div
          role="tablist"
          aria-label="등록 종류"
          className="flex gap-1 rounded-[22px] bg-group p-1"
        >
          {TABS.map((tab) => {
            const active = kind === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setKind(tab.id)}
                className={`flex-1 rounded-[18px] px-3 py-2.5 text-[16px] wght-620 active:opacity-65 ${
                  active
                    ? "bg-[var(--color-tile)] text-fg"
                    : "text-[var(--color-apple-muted)] hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)]"
                }`}
              >
                <span className="block text-center">{tab.label}</span>
                <span className={`mt-0.5 block text-center text-[13px] wght-450 text-sub`}>
                  {tab.hint}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Both stay mounted so a look at the other tab keeps the file, the result and the edits. */}
      <div hidden={kind !== "timetable"}>
        <TimetableImportFlow
          defaultTerm={defaultTerm}
          defaultPeriodSchedule={defaultPeriodSchedule}
          ownerId={ownerId}
        />
      </div>
      <div hidden={kind !== "syllabus"}>
        <SyllabusImportFlow ownerId={ownerId} />
      </div>

      {existingCourseCount > 0 && (
        <ResetPanel resetting={resetting} message={resetMessage} onReset={resetImportedData} />
      )}
    </>
  );
}

function ResetPanel({
  resetting,
  message,
  onReset,
}: {
  resetting: ResetScope | null;
  message: string | null;
  onReset: (scope: ResetScope) => void;
}) {
  const actions: Array<{ scope: ResetScope; label: string; desc: string }> = [
    { scope: "timetable", label: "수업 일정 지우기", desc: "시간표로 넣은 반복 수업" },
    { scope: "syllabus", label: "강의계획서 일정 지우기", desc: "자료에서 넣은 시험, 과제, 발표" },
  ];

  return (
    <section className={plain.section} aria-labelledby="import-reset-title">
      <h2 id="import-reset-title" className={plain.title}>
        다시 넣고 싶을 때
      </h2>
      <p className={plain.lead}>캘린더에 들어간 일정만 지워요. 과목과 올린 파일은 그대로 남아요.</p>
      {message && (
        <p role="status" className={plain.note}>
          {message}
        </p>
      )}
      <ul className={plain.rows}>
        {actions.map((action) => (
          <li key={action.scope}>
            <button
              type="button"
              onClick={() => onReset(action.scope)}
              disabled={resetting !== null}
              className={plain.row}
            >
              <span className="min-w-0">
                <span className={plain.name}>
                  {resetting === action.scope ? "지우는 중…" : action.label}
                </span>
                <span className={plain.sub}>{action.desc}</span>
              </span>
              <ChevronRight size={17} aria-hidden className="shrink-0 text-sub" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Header({ termCourseCount, termLabel }: { termCourseCount: number; termLabel: string }) {
  return (
    <header className="fade-up">
      <BackLink href="/dashboard/calendar" label="일정" />
      <PageHeader
        className="mt-3"
        title="학교 자료 넣기"
        description={
          termCourseCount > 0
            ? `${termLabel}에 ${termCourseCount}과목이 있어요. 새 시간표를 올리면 확인한 뒤 이 학기 시간표 전체가 바뀌고, 새 시간표에 없는 과목은 수업 일정이 빠져요.`
            : "파일을 올리면 수업 시간과 시험, 과제 날짜를 읽어 와요."
        }
      />
    </header>
  );
}
