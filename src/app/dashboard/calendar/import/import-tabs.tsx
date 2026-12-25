"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import plain from "@/components/plain.module.css";
import type { SemesterTerm } from "@/lib/academic";
import { clientErrorMessage } from "@/lib/client-error";
import { SyllabusImportFlow } from "./syllabus-import-flow";
import { TimetableImportFlow } from "./timetable-import-flow";

type Kind = "timetable" | "syllabus";
type ResetScope = "timetable" | "syllabus" | "all";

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
  defaultTerm,
}: {
  initialKind: Kind;
  existingCourseCount: number;
  defaultTerm: { year: number; term: SemesterTerm } | null;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>(initialKind);
  const [resetting, setResetting] = useState<ResetScope | null>(null);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  async function resetImportedData(scope: ResetScope) {
    const label =
      scope === "timetable"
        ? "시간표 수업 일정"
        : scope === "syllabus"
          ? "강의계획서 일정"
          : "학교 자료 일정";
    const ok = window.confirm(
      `${label}을 초기화할까요?\n\n과목과 업로드한 파일은 남기고, 캘린더에 반영된 일정만 지웁니다.`,
    );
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
        setResetMessage(json.error ?? "초기화하지 못했어요.");
        return;
      }
      setResetMessage(`일정 ${json.deletedEvents ?? 0}개를 초기화했어요.`);
      router.refresh();
    } catch (e) {
      setResetMessage(clientErrorMessage(e, "초기화하지 못했어요."));
    } finally {
      setResetting(null);
    }
  }

  return (
    <>
      <Header />

      {existingCourseCount > 0 && (
        <div className="mt-6 fade-up fade-up-2 flex flex-wrap items-center gap-3 rounded-[16px] bg-white px-5 py-4">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[var(--color-apple-action-soft)] text-[15px] wght-700 tabular-nums text-[var(--color-apple-action)]">
            {existingCourseCount}
          </span>
          <p className="flex-1 text-[16px] wght-450 text-[var(--color-apple-muted)]">
            이미{" "}
            <span className="wght-560 text-[var(--color-apple-ink)]">
              {existingCourseCount}과목
            </span>
            이 등록되어 있어요. 새 시간표 이미지를 올리면 확인 후 이 학기 시간표 전체가 새 시간표로
            바뀌어요. 새 시간표에 없는 과목의 수업 일정은 빠져요.
          </p>
        </div>
      )}

      {existingCourseCount > 0 && (
        <ResetPanel resetting={resetting} message={resetMessage} onReset={resetImportedData} />
      )}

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

      {kind === "timetable" ? (
        <TimetableImportFlow defaultTerm={defaultTerm} />
      ) : (
        <SyllabusImportFlow />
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
    {
      scope: "timetable",
      label: "시간표 초기화",
      desc: "반복 수업 일정만 지우기",
    },
    {
      scope: "syllabus",
      label: "강의계획서 초기화",
      desc: "자료에서 넣은 시험, 과제 일정 지우기",
    },
  ];

  return (
    <section className={`${plain.box} mt-6 fade-up fade-up-2`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[16px] wght-700 text-[var(--color-apple-ink)]">등록 내용 초기화</p>
          <p className="mt-1 text-[15px] leading-[1.5] wght-450 text-[var(--color-apple-muted)]">
            요일이 잘못 들어갔거나 새 자료로 다시 잡고 싶을 때, 캘린더 반영분만 지울 수 있어요.
          </p>
          {message && (
            <p className="mt-2 text-[15px] wght-560 text-[var(--color-apple-action)]">{message}</p>
          )}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {actions.map((action) => (
            <button
              key={action.scope}
              type="button"
              onClick={() => onReset(action.scope)}
              disabled={resetting !== null}
              className={`${plain.button} text-left`}
            >
              <span className="block text-[15px] wght-700 text-[var(--color-apple-ink)]">
                {resetting === action.scope ? "초기화 중…" : action.label}
              </span>
              <span className="mt-0.5 block text-[15px] wght-450 text-[var(--color-apple-muted)]">
                {action.desc}
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function Header() {
  return (
    <>
      <nav className="fade-up flex items-center gap-1.5 text-[15px] wght-450 text-[var(--color-apple-muted)]">
        <Link href="/dashboard/calendar" className="hover:text-[var(--color-apple-ink)]">
          캘린더
        </Link>
        <span aria-hidden className="text-[var(--color-apple-hairline)]">
          ›
        </span>
        <span className="wght-560 text-[var(--color-apple-ink)]">학교 자료 넣기</span>
      </nav>

      <header className="mt-6 fade-up fade-up-1 sm:mt-10">
        <h1 className="break-keep text-3xl wght-700 tracking-tight text-fg sm:text-4xl">
          학교 자료 넣기
        </h1>
        <p className="mt-2 max-w-[600px] break-keep text-[16px] leading-[1.6] text-fg-muted">
          파일을 올리면 수업 시간과 시험, 과제 날짜를 읽어 와요.
        </p>
      </header>
    </>
  );
}
