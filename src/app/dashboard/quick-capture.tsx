"use client";

import { Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { validateEventRange } from "@/lib/calendar-event-time";
import type { CalendarRepeatFrequency } from "@/lib/calendar-repetition";
import type { CourseListItem } from "@/lib/data/materials";
import {
  draftStartsAtForSave,
  mondayOfDateKey,
  REMINDER_LABELS,
  repeatSummary,
  weekDayPick,
} from "@/lib/event-parse";
import { addDaysToDateKey, kstDateKey, kstDateKeyToIso, kstParts, kstTimeLabel } from "@/lib/kst";

type Kind = "exam" | "assignment" | "presentation" | "etc";

interface Draft {
  editorId: string;
  title: string;
  kind: Kind;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  weight_percent: number | null;
  notes: string | null;
  location: string | null;
  repeat: { frequency: CalendarRepeatFrequency; until: string } | null;
  reminder_minutes: number | null;
  /** Only the week was named; the user picks the day before saving. */
  week_only: boolean;
  /** HH:MM named with a week-only draft, applied once the day is picked. */
  week_time: string | null;
  week_end_time: string | null;
  /** Started as week-only: the day chooser stays so a mistaken tap can be changed. */
  week_choice: boolean;
  course_id: string | null;
}

const KIND_LABEL: Record<Kind, string> = {
  exam: "시험",
  assignment: "과제",
  presentation: "발표",
  etc: "기타",
};
const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];

/** Match a course named inside the sentence (same rule as the calendar's AI draft panel). */
function guessCourseId(title: string, courses: CourseListItem[]): string | null {
  for (const c of courses) {
    if (title.includes(c.name)) return c.id;
    const first = c.name.split(/\s+/)[0];
    if (first && first.length >= 2 && title.includes(first)) return c.id;
  }
  return null;
}

function dateToken(iso: string): string {
  const p = kstParts(iso);
  return `${p.month}월 ${p.day}일 ${WEEKDAY_KO[p.weekday]}`;
}

function weekDays(startsAt: string): string[] {
  // Monday of the draft's week, also after a day was picked inside it.
  const start = mondayOfDateKey(kstDateKey(startsAt));
  return Array.from({ length: 7 }, (_, index) => addDaysToDateKey(start, index));
}

function weekToken(startsAt: string): string {
  const days = weekDays(startsAt);
  const a = kstParts(kstDateKeyToIso(days[0], "12:00"));
  const b = kstParts(kstDateKeyToIso(days[6], "12:00"));
  return `${a.month}/${a.day}~${b.month}/${b.day} 중 · 요일 미정`;
}

const TOKEN =
  "inline-flex min-h-[28px] items-center rounded-full px-2.5 py-0.5 text-[13px] wght-600";

/** One sentence in, parsed events out. The draft API runs only when the user submits. */
export function QuickCapture({ courses }: { courses: CourseListItem[] }) {
  const router = useRouter();
  const inputId = useId();
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<"idle" | "parsing" | "review" | "saving">("idle");
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const patchDraft = (editorId: string, patch: Partial<Draft>) =>
    setDrafts((prev) => prev.map((d) => (d.editorId === editorId ? { ...d, ...patch } : d)));
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
      abortRef.current?.abort();
    },
    [],
  );

  async function parse(event: React.FormEvent) {
    event.preventDefault();
    if (phase === "parsing" || phase === "saving") return;
    const trimmed = text.trim();
    if (!trimmed) {
      setError("일정을 한 문장으로 적어 주세요");
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase("parsing");
    setError(null);
    setDrafts([]);
    try {
      const res = await fetch("/api/events/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed }),
        signal: controller.signal,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) {
        setError(json.error ?? "정리하지 못했어요. 잠시 뒤에 다시 해 주세요");
        setPhase("idle");
        return;
      }
      const list = (json.events as Partial<Omit<Draft, "editorId" | "course_id">>[]) ?? [];
      if (list.length === 0) {
        setError("일정으로 보이는 내용을 못 찾았어요. 날짜나 시간을 함께 적어 주세요");
        setPhase("idle");
        return;
      }
      setDrafts(
        list.map((d) => ({
          title: d.title ?? "",
          kind: d.kind ?? "etc",
          starts_at: d.starts_at ?? "",
          ends_at: d.ends_at ?? null,
          all_day: d.all_day ?? true,
          weight_percent: d.weight_percent ?? null,
          notes: d.notes ?? null,
          location: d.location ?? null,
          repeat: d.repeat ?? null,
          reminder_minutes: d.reminder_minutes ?? null,
          week_only: d.week_only ?? false,
          week_time: d.week_time ?? null,
          week_end_time: d.week_end_time ?? null,
          week_choice: d.week_only ?? false,
          editorId: crypto.randomUUID(),
          course_id: guessCourseId(d.title ?? "", courses),
        })),
      );
      setPhase("review");
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(
        e instanceof Error && e.message
          ? "연결이 불안정해요. 잠시 뒤에 다시 해 주세요"
          : "연결이 불안정해요",
      );
      setPhase("idle");
    }
  }

  async function save() {
    if (phase !== "review" || drafts.length === 0) return;
    for (const draft of drafts) {
      const problem = !draft.title.trim()
        ? "제목이 비어 있어요"
        : draft.week_only
          ? "요일을 골라 주세요"
          : validateEventRange(draft.starts_at, draft.ends_at, { allowDateOnly: false });
      if (problem) {
        setError(`"${draft.title || "이름 없음"}" ${problem}`);
        return;
      }
    }
    setPhase("saving");
    setError(null);
    const saved = new Set<string>();
    let failure: string | null = null;
    for (const draft of drafts) {
      try {
        const response = await fetch("/api/events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            request_id: draft.editorId,
            course_id: draft.course_id,
            kind: draft.kind,
            title: draft.title,
            notes: draft.notes,
            starts_at: draftStartsAtForSave(draft.starts_at, draft.all_day),
            ends_at: draft.ends_at ? new Date(draft.ends_at).toISOString() : null,
            all_day: draft.all_day,
            weight_percent: draft.repeat ? null : draft.weight_percent,
            location: draft.location?.trim() || null,
            reminder_minutes: draft.reminder_minutes,
            ...(draft.repeat ? { repeat: draft.repeat } : {}),
          }),
        });
        const json = await response.json().catch(() => ({}));
        if (!response.ok || !json.ok) {
          failure = `"${draft.title}"을 넣지 못했어요. ${json.error ?? "다시 해 주세요"}`;
          break;
        }
        saved.add(draft.editorId);
      } catch {
        failure = `"${draft.title}"이 들어갔는지 확인하지 못했어요. 연결을 확인하고 다시 해 주세요`;
        break;
      }
    }
    if (saved.size) {
      router.refresh();
      setToast(true);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastTimer.current = setTimeout(() => setToast(false), 2400);
    }
    if (failure) {
      setDrafts((prev) => prev.filter((d) => !saved.has(d.editorId)));
      setError(failure);
      setPhase("review");
      return;
    }
    setDrafts([]);
    setText("");
    setPhase("idle");
  }

  const busy = phase === "parsing" || phase === "saving";

  return (
    <section aria-label="무엇이든 적기">
      <form
        onSubmit={parse}
        className="glass-card home-glass flex items-center gap-2 rounded-[30px] py-2 pr-2 pl-[18px]"
      >
        <Plus size={18} strokeWidth={2.2} aria-hidden className="shrink-0 text-accent" />
        <label htmlFor={inputId} className="sr-only">
          일정이나 할 일을 문장으로 적기
        </label>
        <input
          id={inputId}
          value={text}
          readOnly={phase === "parsing" || phase === "saving"}
          onChange={(e) => {
            setText(e.target.value);
            if (phase === "review") {
              setPhase("idle");
              setDrafts([]);
            }
          }}
          autoComplete="off"
          maxLength={500}
          placeholder="목요일 3시 운영체제 시험"
          className="h-11 min-w-0 flex-1 border-0 bg-transparent text-[16px] wght-500 text-fg outline-none placeholder:text-fg-muted"
        />
        {text.trim() && phase !== "review" && (
          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-accent px-4 text-[15px] wght-600 text-on-accent disabled:opacity-60"
          >
            {phase === "parsing" ? "정리하는 중" : "정리"}
          </button>
        )}
      </form>

      <div aria-live="polite" className="px-1.5">
        {error && (
          <p role="alert" className="mt-2 break-keep text-[14px] text-urgent-strong">
            {error}
          </p>
        )}
        {phase === "parsing" && !error && (
          <p className="mt-2 text-[14px] text-fg-muted">문장에서 날짜와 시간을 찾고 있어요</p>
        )}
        {(phase === "review" || phase === "saving") && drafts.length > 0 && (
          <div className="glass-card home-glass mt-3 p-4">
            <ul className="m-0 grid list-none gap-3 p-0">
              {drafts.map((d) => (
                <li key={d.editorId} className="min-w-0">
                  <p className="break-keep text-[15px] wght-600 [overflow-wrap:anywhere]">
                    {d.title}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {d.week_only ? (
                      <>
                        <span className={`${TOKEN} bg-accent-soft text-accent`}>
                          {weekToken(d.starts_at)}
                        </span>
                        {d.week_time && (
                          <span className={`${TOKEN} bg-accent-soft text-accent tabular-nums`}>
                            <span className="sr-only">시간 </span>
                            {d.week_time}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className={`${TOKEN} bg-accent-soft text-accent`}>
                          <span className="sr-only">날짜 </span>
                          {dateToken(d.starts_at)}
                        </span>
                        <span className={`${TOKEN} bg-accent-soft text-accent tabular-nums`}>
                          <span className="sr-only">시간 </span>
                          {d.all_day ? "종일" : kstTimeLabel(d.starts_at)}
                        </span>
                      </>
                    )}
                    {d.location && (
                      <span className={`${TOKEN} bg-surface-strong text-fg-muted`}>
                        <span className="sr-only">장소 </span>
                        {d.location}
                      </span>
                    )}
                    {d.repeat && (
                      <RemovableToken
                        label={repeatSummary(d.repeat)}
                        removeLabel="반복 빼기"
                        disabled={phase === "saving"}
                        onRemove={() => patchDraft(d.editorId, { repeat: null })}
                      />
                    )}
                    {d.reminder_minutes != null && (
                      <RemovableToken
                        label={REMINDER_LABELS[d.reminder_minutes] ?? "알림"}
                        removeLabel="알림 빼기"
                        disabled={phase === "saving"}
                        onRemove={() => patchDraft(d.editorId, { reminder_minutes: null })}
                      />
                    )}
                    <span
                      className={`${TOKEN} ${d.kind === "exam" ? "home-warn-soft" : "bg-surface-strong text-fg-muted"}`}
                    >
                      <span className="sr-only">종류 </span>
                      {KIND_LABEL[d.kind]}
                    </span>
                  </div>
                  {d.week_choice && (
                    <fieldset className="mt-2 min-w-0">
                      <legend className="text-[13px] wght-600 text-fg">
                        {d.week_only ? "요일을 골라 주세요" : "요일"}
                      </legend>
                      <div className="mt-1.5 grid grid-cols-7 gap-1">
                        {weekDays(d.starts_at).map((key) => {
                          const picked = !d.week_only && kstDateKey(d.starts_at) === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              aria-pressed={picked}
                              disabled={phase === "saving" || key < kstDateKey(new Date())}
                              onClick={() =>
                                setDrafts((prev) =>
                                  prev.map((item) =>
                                    item.editorId === d.editorId
                                      ? {
                                          ...item,
                                          ...weekDayPick(key, item.week_time, item.week_end_time),
                                        }
                                      : item,
                                  ),
                                )
                              }
                              aria-label={`${dateToken(kstDateKeyToIso(key, "12:00"))}요일로 정하기`}
                              className={`flex min-h-11 flex-col items-center justify-center rounded-xl disabled:opacity-35 ${picked ? "bg-accent text-on-accent" : "bg-surface-strong text-fg"}`}
                            >
                              <span
                                className={`text-[11px] wght-600 ${picked ? "text-on-accent" : "text-fg-muted"}`}
                              >
                                {WEEKDAY_KO[kstParts(kstDateKeyToIso(key, "12:00")).weekday]}
                              </span>
                              <span className="text-[14px] tabular-nums wght-600">
                                {kstParts(kstDateKeyToIso(key, "12:00")).day}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={save}
                disabled={phase === "saving"}
                className="inline-flex min-h-[48px] flex-1 basis-[140px] items-center justify-center rounded-full bg-accent px-5 text-[16px] wght-600 text-on-accent disabled:opacity-60"
              >
                {phase === "saving" ? "넣는 중" : "넣기"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrafts([]);
                  setPhase("idle");
                }}
                disabled={phase === "saving"}
                className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-surface-strong px-5 text-[15px] wght-600 text-fg-muted"
              >
                취소
              </button>
            </div>
          </div>
        )}
      </div>

      <div
        role="status"
        className={`pointer-events-none fixed left-1/2 z-[60] -translate-x-1/2 rounded-[22px] bg-[rgb(29_29_31/0.92)] px-[18px] py-3 text-[14px] wght-600 text-white transition-all duration-300 bottom-[calc(96px+env(safe-area-inset-bottom))] ${toast ? "translate-y-0 opacity-100" : "translate-y-5 opacity-0"}`}
      >
        {toast ? "넣었어요" : ""}
      </div>
    </section>
  );
}

/** A parsed extra (repeat, reminder) shown before saving, with a way to drop it. */
function RemovableToken({
  label,
  removeLabel,
  disabled,
  onRemove,
}: {
  label: string;
  removeLabel: string;
  disabled: boolean;
  onRemove: () => void;
}) {
  return (
    <span className={`${TOKEN} gap-1 bg-surface-strong pr-1 text-fg-muted`}>
      {label}
      <button
        type="button"
        onClick={onRemove}
        disabled={disabled}
        aria-label={removeLabel}
        // 44px hit area around a small icon; negative margins keep the chip's height.
        className="-my-2 -mr-2 inline-flex size-11 items-center justify-center rounded-full text-fg-muted disabled:opacity-35"
      >
        <X aria-hidden className="size-3.5" />
      </button>
    </span>
  );
}
