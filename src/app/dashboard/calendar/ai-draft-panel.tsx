"use client";
import {
  cloneElement,
  isValidElement,
  type ReactElement,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { validateEventRange } from "@/lib/calendar-event-time";
import {
  type CalendarRepeatFrequency,
  calendarRepeatEndDates,
  calendarRepeatLabels,
} from "@/lib/calendar-repetition";
import { clientErrorMessage } from "@/lib/client-error";
import {
  draftStartsAtForSave,
  normalizeRepeat,
  REMINDER_LABELS,
  repeatSummary,
  weekDayPick,
} from "@/lib/event-parse";
import { useSpeechInput } from "@/lib/hooks/use-speech-input";
import {
  addDaysToDateKey,
  dateKeyToDayNumber,
  kstDateKey,
  kstDateKeyToIso,
  kstParts,
  kstTimeLabel,
} from "@/lib/kst";
import type { CourseOption } from "./calendar-board";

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
  /** Only the week was given ("다음 주 술약속"): the user still has to pick the day. */
  week_only: boolean;
  /** HH:MM named with a week-only draft, applied once the day is picked. */
  week_time: string | null;
  week_end_time: string | null;
  confidence: number;
  course_id: string | null;
  selected: boolean;
}

// kind를 작은 회색 캡션으로만. 컬러 pill·도트 X (§10).
const KIND_CAPTION: Record<Kind, string> = {
  exam: "시험",
  assignment: "과제",
  presentation: "발표",
  etc: "기타",
};

const WEEKDAY_SHORT = ["일", "월", "화", "수", "목", "금", "토"];

export interface DraftSaveResult {
  startsAt: string;
  count: number;
  complete: boolean;
}

export function EventAIDraftPanel({
  courses,
  busy: saving,
  setBusy,
  onClose,
  onDone,
  onSwitchToManual,
}: {
  courses: CourseOption[];
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onClose: () => void;
  onDone: (result: DraftSaveResult) => void;
  onSwitchToManual: () => void;
}) {
  const [text, setText] = useState("");
  const [phase, setPhase] = useState<"input" | "review">("input");
  const [parsing, setParsing] = useState(false);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [savedCount, setSavedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const reviewTitleRef = useRef<HTMLHeadingElement>(null);
  const parseRequest = useRef<AbortController | null>(null);
  const busy = parsing || saving;

  useEffect(() => () => parseRequest.current?.abort(), []);
  useEffect(() => {
    if (phase === "review") reviewTitleRef.current?.focus();
  }, [phase]);

  // 음성 입력 — 한국어 받아쓰기. 지원 안 되는 브라우저면 버튼 자체 안 보임.
  const speech = useSpeechInput("ko-KR");

  function handleToggleMic() {
    if (speech.listening) {
      speech.stop();
      return;
    }
    speech.start({
      onFinal: (transcript) => {
        // 입력란이 비었으면 그대로, 뭐가 있으면 줄바꿈 append.
        setText((prev) => {
          const cur = prev.trim();
          if (!cur) return transcript;
          return `${cur}\n${transcript}`;
        });
      },
      onError: (reason) => {
        if (reason) setError(reason);
      },
    });
  }

  async function handleParse() {
    if (busy) return;
    const trimmed = text.trim();
    if (!trimmed) {
      setError("일정을 자유롭게 적어주세요");
      return;
    }
    if (speech.listening) speech.stop();
    const controller = new AbortController();
    parseRequest.current = controller;
    setParsing(true);
    setError(null);
    try {
      const res = await fetch("/api/events/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed }),
        signal: controller.signal,
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error ?? "정리에 실패했어요");
        return;
      }
      const arr =
        (json.events as Partial<Omit<Draft, "selected" | "course_id" | "editorId">>[]) ?? [];
      if (arr.length === 0) {
        setError("일정으로 보이는 내용을 못 찾았어요");
        return;
      }
      setDrafts(
        arr.map((d) => ({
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
          confidence: d.confidence ?? 0.5,
          editorId: crypto.randomUUID(),
          course_id: guessCourseId(d.title ?? "", courses),
          selected: true,
        })),
      );
      setPhase("review");
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(clientErrorMessage(e, "연결이 잠깐 끊겼어요. 다시 시도해 주세요."));
      }
    } finally {
      if (!controller.signal.aborted) setParsing(false);
    }
  }

  async function handleConfirm() {
    if (busy) return;
    const picked = drafts.filter((draft) => draft.selected);
    if (picked.length === 0) return;

    for (const draft of picked) {
      const problem = !draft.title.trim()
        ? "제목을 적어주세요."
        : draft.week_only
          ? "요일을 골라 주세요."
          : validateEventRange(draft.starts_at, draft.ends_at, { allowDateOnly: false });
      if (problem) {
        setExpandedId(draft.editorId);
        setError(`"${draft.title || "이름 없음"}" · ${problem}`);
        return;
      }
    }

    setBusy(true);
    setError(null);
    const saved = new Set<string>();
    let failure: string | null = null;
    try {
      for (const draft of picked) {
        try {
          const response = await fetch("/api/events", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              request_id: draft.editorId,
              course_id: draft.course_id,
              kind: draft.kind,
              title: draft.title.trim(),
              notes: draft.notes,
              starts_at: draftStartsAtForSave(draft.starts_at, draft.all_day),
              ends_at: draft.ends_at ? new Date(draft.ends_at).toISOString() : null,
              all_day: draft.all_day,
              // A grade weight belongs to one event, not to every repeat.
              weight_percent: draft.repeat ? null : draft.weight_percent,
              location: draft.location?.trim() || null,
              reminder_minutes: draft.reminder_minutes,
              ...(draft.repeat ? { repeat: draft.repeat } : {}),
            }),
          });
          const json = await response.json();
          if (!response.ok || !json.ok) {
            failure = `"${draft.title}" 일정을 추가하지 못했어요. ${json.error ?? "다시 시도해 주세요."}`;
            break;
          }
          saved.add(draft.editorId);
        } catch {
          failure = `"${draft.title}" 일정을 저장했는지 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.`;
          break;
        }
      }

      if (failure) {
        if (saved.size) {
          setDrafts((previous) => previous.filter((draft) => !saved.has(draft.editorId)));
          setSavedCount(savedCount + saved.size);
          setExpandedId(null);
        }
        setError(failure);
      }

      if (saved.size) {
        onDone({
          startsAt: picked[0].starts_at,
          count: savedCount + saved.size,
          complete: failure === null,
        });
      }
    } finally {
      setBusy(false);
    }
  }

  function updateDraft(id: string, patch: Partial<Draft>) {
    setDrafts((previous) =>
      previous.map((draft) => {
        if (draft.editorId !== id) return draft;
        const next = { ...draft, ...patch };
        // A new first date moves the valid range of the repeat's end date with it.
        if (patch.starts_at && next.repeat && Number.isFinite(Date.parse(next.starts_at))) {
          const startKey = kstDateKey(next.starts_at);
          next.repeat =
            normalizeRepeat(next.repeat, startKey) ??
            normalizeRepeat({ frequency: next.repeat.frequency, until: null }, startKey) ??
            next.repeat;
        }
        return next;
      }),
    );
  }

  function removeDraft(id: string) {
    setDrafts((previous) => previous.filter((draft) => draft.editorId !== id));
    setExpandedId((current) => (current === id ? null : current));
  }

  // ─── 검토 단계 ────────────────────────────────────────────────────────
  if (phase === "review") {
    const selectedCount = drafts.filter((d) => d.selected).length;
    return (
      <article className="relative">
        {/* 우상단 닫기 — popover 톤. EventDetailPanel InspectorIconButton과 같은 모양. */}
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label="닫기"
          title="닫기"
          className="absolute right-3 top-3 z-10 inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--color-apple-muted)] transition-colors hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)]"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
            <title>아이콘</title>
            <path
              d="M3.5 3.5l7 7M10.5 3.5l-7 7"
              stroke="currentColor"
              strokeWidth={1.3}
              strokeLinecap="round"
            />
          </svg>
        </button>

        <div className="flex flex-col px-5 pb-5 pt-6 sm:px-6">
          {/* 헤드라인 — eyebrow X. Cron/Notion은 굵은 한 줄로 시작. */}
          <h3
            ref={reviewTitleRef}
            tabIndex={-1}
            className="pr-10 text-[20px] leading-[1.25] wght-700 text-[var(--color-apple-ink)] sm:text-[22px]"
            style={{ letterSpacing: "-0.018em" }}
          >
            일정을 확인하고 추가하세요
          </h3>
          <p
            className="mt-1.5 text-[13px] wght-450 text-[var(--color-apple-muted)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            <span className="tabular-nums wght-560 text-[var(--color-apple-ink)]">
              {savedCount > 0 ? `${savedCount}개 추가됨` : `후보 ${drafts.length}개`}
            </span>
            <span className="mx-1.5 text-[var(--color-apple-hairline)]">·</span>
            <span className="tabular-nums wght-560 text-[var(--color-apple-action)]">
              {selectedCount}개 선택됨
            </span>
          </p>

          {/* 카드 리스트 — 그릇 살림. shadow-sm + rounded-xl + 흰 배경. */}
          <fieldset disabled={busy} className="mt-5 min-w-0">
            <legend className="sr-only">추가할 일정</legend>
            <ul className="flex flex-col gap-2.5">
              {drafts.map((draft) => (
                <DraftCard
                  key={draft.editorId}
                  draft={draft}
                  courses={courses}
                  expanded={expandedId === draft.editorId}
                  onToggle={() => updateDraft(draft.editorId, { selected: !draft.selected })}
                  onChange={(patch) => updateDraft(draft.editorId, patch)}
                  onExpand={() =>
                    setExpandedId((id) => (id === draft.editorId ? null : draft.editorId))
                  }
                  onRemove={() => removeDraft(draft.editorId)}
                />
              ))}
            </ul>
          </fieldset>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-[8px] bg-[var(--color-urgent-soft)] px-3 py-2 text-[12px] wght-560 text-[var(--color-urgent-strong)]"
            >
              {error}
            </p>
          )}

          <div className="mt-5 flex items-center justify-between gap-2">
            {savedCount === 0 && (
              <button
                type="button"
                onClick={() => {
                  setPhase("input");
                  setDrafts([]);
                  setExpandedId(null);
                  setError(null);
                }}
                disabled={busy}
                className="rounded-[8px] px-3 py-2 text-[13px] wght-560 text-[var(--color-apple-muted)] transition-colors hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)] disabled:opacity-50"
                style={{ letterSpacing: "-0.012em" }}
              >
                다시 적기
              </button>
            )}
            <button
              type="button"
              onClick={handleConfirm}
              disabled={busy || selectedCount === 0}
              className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[var(--color-apple-action)] px-4 py-2.5 text-[13.5px] wght-620 text-on-accent transition-colors hover:bg-[var(--color-apple-action-hover)] disabled:opacity-40"
              style={{ letterSpacing: "-0.012em" }}
            >
              {busy ? (
                <>
                  <Spinner />
                  추가 중
                </>
              ) : (
                `${selectedCount}개 캘린더에 추가`
              )}
            </button>
          </div>
        </div>
      </article>
    );
  }

  // ─── 입력 단계 ────────────────────────────────────────────────────────
  const trimmedReady = text.trim().length > 0;
  return (
    <article className="relative">
      <button
        type="button"
        onClick={onClose}
        aria-label="닫기"
        title="닫기"
        className="absolute right-3 top-3 z-10 inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--color-apple-muted)] transition-colors hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)]"
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
          <title>아이콘</title>
          <path
            d="M3.5 3.5l7 7M10.5 3.5l-7 7"
            stroke="currentColor"
            strokeWidth={1.3}
            strokeLinecap="round"
          />
        </svg>
      </button>

      <div className="flex flex-col px-5 pb-5 pt-6 sm:px-6">
        {/* 헤더 — Cron 톤. eyebrow X. 작은 sparkle 아이콘 + 큰 한 줄. */}
        <div className="flex items-center gap-2">
          <span
            aria-hidden
            className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--color-apple-action-soft)] text-[var(--color-apple-action)]"
          >
            <SparkleIcon />
          </span>
          <h3
            className="text-[20px] leading-[1.25] wght-700 text-[var(--color-apple-ink)] sm:text-[22px]"
            style={{ letterSpacing: "-0.018em" }}
          >
            문장으로 일정 추가
          </h3>
        </div>
        <p
          className="mt-1.5 pl-8 text-[13px] wght-450 text-[var(--color-apple-muted)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          한 줄에 일정 하나씩 적으면 날짜와 시간을 찾아드려요.
        </p>

        {/* textarea 그릇 — 12px rounded + border + focus-within cobalt ring + 패딩.
            placeholder가 곧 라벨 역할인 borderless 톤은 사용자가 비어있다고 화남 → 명시적 그릇.
            우측 하단에 mic 버튼 — 한국어 받아쓰기. 지원 안 되는 브라우저에선 자체적으로 안 보임. */}
        <div className="mt-4 flex flex-col rounded-[12px] border border-[var(--color-apple-hairline)] bg-white px-4 py-3 transition-all duration-150 focus-within:border-[var(--color-apple-action)] focus-within:shadow-[0_0_0_3px_rgba(0,113,227,0.15)]">
          <textarea
            aria-label="일정 문장"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            maxLength={2000}
            readOnly={busy}
            placeholder={EXAMPLE_PLACEHOLDER}
            className="w-full resize-none border-0 bg-transparent p-0 text-base leading-[1.55] wght-450 text-[var(--color-apple-ink)] outline-none placeholder:text-[var(--color-apple-muted)]"
            style={{ letterSpacing: "-0.012em" }}
          />
          {/* interim 미리보기 + mic 버튼. interim은 회색 italic으로 "지금 듣고 있어요" 느낌만. */}
          {(speech.supported || speech.interim) && (
            <div className="mt-2 flex items-end justify-between gap-3">
              <p
                className={`min-h-[16px] flex-1 text-[12.5px] italic wght-450 ${
                  speech.listening
                    ? "text-[var(--color-apple-action)]"
                    : "text-[var(--color-apple-muted)]/60"
                }`}
                style={{ letterSpacing: "-0.012em" }}
                aria-live="polite"
              >
                {speech.listening ? (speech.interim ? `“${speech.interim}”` : "듣고 있어요…") : ""}
              </p>
              {speech.supported && (
                <button
                  type="button"
                  onClick={handleToggleMic}
                  disabled={busy}
                  aria-pressed={speech.listening}
                  aria-label={speech.listening ? "음성 입력 중지" : "음성 입력 시작"}
                  className={
                    speech.listening
                      ? "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--color-urgent)] text-white shadow-[0_2px_8px_-2px_rgba(255,69,58,0.6)] transition-all duration-150 hover:scale-105"
                      : "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--color-apple-hairline)] bg-white text-[var(--color-apple-muted)] transition-all duration-150 hover:border-[var(--color-apple-action)] hover:text-[var(--color-apple-action)]"
                  }
                >
                  <MicIcon active={speech.listening} />
                </button>
              )}
            </div>
          )}
        </div>

        {/* 예시 칩 — 클릭 가능. 학습 어포던스를 미세 라벨로 분명히. */}
        <div className="mt-4 flex flex-col gap-2">
          <p className="text-[11px] wght-560 text-[var(--color-apple-muted)]">눌러서 채우기</p>
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                disabled={busy}
                onClick={() =>
                  setText((prev) => {
                    const cur = prev.trim();
                    if (!cur) return ex;
                    // 이미 같은 예시가 들어있으면 토글로 빼주기 (학습용 칩 안전장치).
                    if (cur === ex || cur.split(/\n/).includes(ex)) return cur;
                    return `${cur}\n${ex}`;
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--color-apple-hairline)] bg-white px-3 py-1.5 text-[12.5px] wght-450 text-[var(--color-apple-ink)] transition-all duration-150 hover:-translate-y-px hover:border-[var(--color-apple-action)] hover:text-[var(--color-apple-action)] hover:shadow-[0_1px_2px_rgba(0,113,227,0.12)] active:translate-y-0 active:scale-[0.98]"
                style={{ letterSpacing: "-0.012em" }}
              >
                <PlusIcon />
                <span>{ex}</span>
              </button>
            ))}
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-[8px] bg-[var(--color-urgent-soft)] px-3 py-2 text-[12px] wght-560 text-[var(--color-urgent-strong)]"
          >
            {error}
          </p>
        )}

        {/* 액션. */}
        <div className="mt-6 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onSwitchToManual}
            disabled={busy}
            className="rounded-[8px] px-3 py-2 text-[13px] wght-560 text-[var(--color-apple-muted)] transition-colors hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)] disabled:opacity-50"
            style={{ letterSpacing: "-0.012em" }}
          >
            직접 적기
          </button>
          <button
            type="button"
            onClick={handleParse}
            disabled={busy || !trimmedReady}
            className="inline-flex items-center gap-2 rounded-[10px] bg-[var(--color-apple-action)] px-4 py-2.5 text-[13.5px] wght-620 text-on-accent shadow-[0_1px_2px_rgba(0,0,0,0.06),0_4px_12px_-4px_rgba(0,113,227,0.32)] transition-all duration-200 hover:bg-[var(--color-apple-action-hover)] hover:shadow-[0_1px_2px_rgba(0,0,0,0.06),0_8px_20px_-4px_rgba(0,113,227,0.42)] active:scale-[0.98] disabled:opacity-40 disabled:shadow-none disabled:hover:bg-[var(--color-apple-action)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            {busy ? (
              <>
                <Spinner />
                정리 중
              </>
            ) : (
              "일정 미리보기"
            )}
          </button>
        </div>
      </div>
    </article>
  );
}

function DraftCard({
  draft,
  courses,
  expanded,
  onToggle,
  onChange,
  onExpand,
  onRemove,
}: {
  draft: Draft;
  courses: CourseOption[];
  expanded: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<Draft>) => void;
  onExpand: () => void;
  onRemove: () => void;
}) {
  const lowConfidence = draft.confidence < 0.75;
  // The only doubt about a week-only draft was its day; once the student picks it, the
  // "확인 필요" badge has nothing left to ask.
  const pickDay = (dateKey: string) => ({
    ...weekDayPick(dateKey, draft.week_time, draft.week_end_time),
    confidence: Math.max(draft.confidence, 0.75),
  });
  const courseName = courses.find((c) => c.id === draft.course_id)?.name;

  const dDay = computeDDay(draft.starts_at);
  const dDayColor =
    dDay.tone === "urgent"
      ? "var(--color-urgent)"
      : dDay.tone === "warm"
        ? "var(--color-apple-ink)"
        : "var(--color-apple-muted)";

  const meta = draft.week_only
    ? `${formatWeekLine(draft.starts_at)}${draft.week_time ? ` · ${draft.week_time}` : ""}`
    : formatMetaLine(draft.starts_at, draft.ends_at, draft.all_day);
  const extras = [
    draft.location,
    draft.repeat ? repeatSummary(draft.repeat) : null,
    draft.reminder_minutes != null ? (REMINDER_LABELS[draft.reminder_minutes] ?? null) : null,
  ].filter(Boolean);

  return (
    <li
      className={`group relative rounded-[12px] border bg-white transition-all duration-150 ${
        draft.selected
          ? "border-[var(--color-apple-action)] shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_-12px_rgba(0,113,227,0.28)]"
          : "border-[var(--color-apple-hairline-soft)] opacity-45 shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:opacity-70"
      } hover:-translate-y-px`}
    >
      <div className="flex items-start py-1 pl-1.5 pr-1.5">
        <button
          type="button"
          onClick={onToggle}
          aria-pressed={draft.selected}
          className="min-w-0 flex-1 rounded-lg px-2.5 py-2 text-left"
        >
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-[15px] wght-700 text-[var(--color-apple-ink)] [overflow-wrap:anywhere]">
              {draft.title || "이름 없음"}
            </span>
            {lowConfidence && !draft.week_only && (
              <span className="text-[11px] wght-560 text-[var(--color-apple-muted)]">
                확인 필요
              </span>
            )}
          </span>
          <span className="mt-1 block text-[12.5px] wght-450 text-[var(--color-apple-muted)]">
            <span className="tabular-nums">{meta}</span>
            <span className="mx-1.5">·</span>
            <span>{KIND_CAPTION[draft.kind]}</span>
            {courseName && <span> · {courseName}</span>}
          </span>
          {extras.length > 0 && (
            <span className="mt-0.5 block text-[12px] wght-450 text-[var(--color-apple-muted)] [overflow-wrap:anywhere]">
              {extras.join(" · ")}
            </span>
          )}
        </button>

        <div className="flex shrink-0 flex-col items-end">
          <div className="flex items-center gap-0.5">
            <CardIconButton ariaLabel={expanded ? "편집 접기" : "편집"} onClick={onExpand}>
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden>
                <title>아이콘</title>
                <path
                  d="M9.5 2.5l2 2-7 7H2.5v-2l7-7z"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </CardIconButton>
            <CardIconButton ariaLabel="이 일정 빼기" destructive onClick={onRemove}>
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden>
                <title>아이콘</title>
                <path
                  d="M3 4h8M5.5 4V2.5h3V4M4 4l.5 8h5L10 4M6 6.5v3.5M8 6.5v3.5"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </CardIconButton>
          </div>
          {dDay.label && !draft.week_only && (
            <span className="px-2 text-[13px] tabular-nums wght-700" style={{ color: dDayColor }}>
              {dDay.label}
            </span>
          )}
        </div>
      </div>

      {draft.week_only && (
        <WeekdayPicker
          weekStart={kstDateKey(draft.starts_at)}
          onPick={(dateKey) => onChange(pickDay(dateKey))}
        />
      )}

      {/* 인라인 편집 트레이 — explicit expand. focus-within implicit 폐기. */}
      {expanded && (
        <div className="relative z-[2] flex flex-col gap-3 border-t border-[var(--color-apple-hairline-soft)] px-4 py-3">
          {/* 제목 인라인 편집 */}
          <FieldRow label="제목">
            <input
              type="text"
              value={draft.title}
              maxLength={120}
              onChange={(e) => onChange({ title: e.target.value })}
              className="w-full rounded-[6px] border border-[var(--color-apple-hairline)] bg-white px-2.5 py-1.5 text-base wght-560 text-[var(--color-apple-ink)] outline-none transition-colors focus:border-[var(--color-apple-action)]"
              style={{ letterSpacing: "-0.012em" }}
            />
          </FieldRow>
          <div className="grid gap-3">
            <FieldRow label="시작 (한국 시간)">
              <input
                type={draft.all_day ? "date" : "datetime-local"}
                value={eventTimeInputValue(draft.starts_at, draft.all_day)}
                onChange={(e) => {
                  const value = e.target.value;
                  // Typing a date for a week-only draft is the same as picking that day.
                  if (draft.week_only && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
                    onChange(pickDay(value));
                    return;
                  }
                  onChange({ starts_at: kstInputToIso(value, "09:00"), week_only: false });
                }}
                className="w-full rounded-[6px] border border-[var(--color-apple-hairline)] bg-white px-2.5 py-1.5 text-base tabular-nums text-[var(--color-apple-ink)] outline-none focus:border-[var(--color-apple-action)]"
              />
            </FieldRow>
            <FieldRow label="종료 (선택)">
              <input
                type={draft.all_day ? "date" : "datetime-local"}
                value={eventTimeInputValue(draft.ends_at, draft.all_day)}
                onChange={(e) =>
                  onChange({ ends_at: kstInputToIso(e.target.value, "23:59") || null })
                }
                className="w-full rounded-[6px] border border-[var(--color-apple-hairline)] bg-white px-2.5 py-1.5 text-base tabular-nums text-[var(--color-apple-ink)] outline-none focus:border-[var(--color-apple-action)]"
              />
            </FieldRow>
            <FieldRow label="장소 (선택)">
              <input
                type="text"
                value={draft.location ?? ""}
                maxLength={200}
                onChange={(e) => onChange({ location: e.target.value || null })}
                className="w-full rounded-[6px] border border-[var(--color-apple-hairline)] bg-white px-2.5 py-1.5 text-base wght-450 text-[var(--color-apple-ink)] outline-none transition-colors focus:border-[var(--color-apple-action)]"
              />
            </FieldRow>
            <FieldRow label="알림">
              <select
                value={draft.reminder_minutes ?? ""}
                onChange={(e) =>
                  onChange({
                    reminder_minutes: e.target.value === "" ? null : Number(e.target.value),
                  })
                }
                className="w-full rounded-[6px] border border-[var(--color-apple-hairline)] bg-white px-2.5 py-1.5 text-base wght-450 text-[var(--color-apple-ink)] outline-none transition-colors focus:border-[var(--color-apple-action)]"
              >
                <option value="">알림 없음</option>
                {Object.entries(REMINDER_LABELS).map(([minutes, label]) => (
                  <option key={minutes} value={minutes}>
                    {label}
                  </option>
                ))}
              </select>
            </FieldRow>
            {draft.repeat && (
              <FieldRow label={`${calendarRepeatLabels[draft.repeat.frequency]} 반복 끝나는 날`}>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={draft.repeat.until}
                    {...repeatUntilBounds(draft)}
                    onChange={(e) => {
                      const repeat = draft.repeat;
                      if (repeat && e.target.value)
                        onChange({ repeat: { ...repeat, until: e.target.value } });
                    }}
                    className="min-w-0 flex-1 rounded-[6px] border border-[var(--color-apple-hairline)] bg-white px-2.5 py-1.5 text-base tabular-nums text-[var(--color-apple-ink)] outline-none focus:border-[var(--color-apple-action)]"
                  />
                  <button
                    type="button"
                    onClick={() => onChange({ repeat: null })}
                    className="min-h-11 shrink-0 rounded-[6px] px-2.5 text-[14px] wght-560 text-[var(--color-apple-action)]"
                  >
                    반복 빼기
                  </button>
                </div>
              </FieldRow>
            )}
            {courses.length > 0 && (
              <FieldRow label="강의">
                <select
                  value={draft.course_id ?? ""}
                  onChange={(e) => onChange({ course_id: e.target.value || null })}
                  className="w-full rounded-[6px] border border-[var(--color-apple-hairline)] bg-white px-2.5 py-1.5 text-[12.5px] wght-450 text-[var(--color-apple-ink)] outline-none transition-colors focus:border-[var(--color-apple-action)]"
                  style={{ letterSpacing: "-0.012em" }}
                >
                  <option value="">강의 없음</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </FieldRow>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function repeatUntilBounds(draft: Draft): { min?: string; max?: string } {
  if (!draft.repeat || !Number.isFinite(Date.parse(draft.starts_at))) return {};
  const { min, max } = calendarRepeatEndDates(kstDateKey(draft.starts_at), draft.repeat.frequency);
  return { min, max };
}

/** Day chips for a draft that only named a week; one tap fixes the date. */
function WeekdayPicker({
  weekStart,
  onPick,
}: {
  weekStart: string;
  onPick: (dateKey: string) => void;
}) {
  const todayKey = kstDateKey(new Date());
  const days = Array.from({ length: 7 }, (_, index) => addDaysToDateKey(weekStart, index));
  return (
    <div className="border-t border-[var(--color-apple-hairline-soft)] px-4 py-3">
      <p className="text-[12px] wght-560 text-[var(--color-apple-ink)]">요일을 골라 주세요</p>
      <div className="mt-2 grid grid-cols-7 gap-1">
        {days.map((key) => {
          const { day, weekday } = kstParts(kstDateKeyToIso(key, "12:00"));
          const past = key < todayKey;
          return (
            <button
              key={key}
              type="button"
              disabled={past}
              onClick={() => onPick(key)}
              aria-label={`${formatDateKey(key)}로 정하기`}
              className="flex min-h-11 flex-col items-center justify-center rounded-lg border border-[var(--color-apple-hairline)] bg-white text-[var(--color-apple-ink)] transition-colors hover:border-[var(--color-apple-action)] hover:text-[var(--color-apple-action)] disabled:opacity-35 disabled:hover:border-[var(--color-apple-hairline)] disabled:hover:text-[var(--color-apple-ink)]"
            >
              <span
                className={`text-[11px] wght-560 ${weekday === 0 ? "text-[var(--color-urgent-strong)]" : "text-[var(--color-apple-muted)]"}`}
              >
                {WEEKDAY_SHORT[weekday]}
              </span>
              <span className="text-[13px] tabular-nums wght-620">{day}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 인라인 편집 라벨. */
function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  const controlId = useId();
  return (
    <label htmlFor={controlId} className="flex flex-1 flex-col gap-1">
      <span className="text-[10.5px] wght-560 text-[var(--color-apple-muted)]">{label}</span>
      {isValidElement(children)
        ? cloneElement(children as ReactElement<{ id?: string }>, { id: controlId })
        : children}
    </label>
  );
}

/** 카드 우상단 작은 액션 아이콘 — EventDetailPanel InspectorIconButton 톤. */
function CardIconButton({
  ariaLabel,
  destructive = false,
  onClick,
  children,
}: {
  ariaLabel: string;
  destructive?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={`inline-flex size-11 items-center justify-center rounded-lg sm:size-9 text-[var(--color-apple-muted)] transition-colors hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)] ${
        destructive
          ? "hover:bg-[var(--color-urgent-soft)] hover:text-[var(--color-urgent-strong)]"
          : ""
      }`}
    >
      {children}
    </button>
  );
}

function SparkleIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden>
      <title>아이콘</title>
      <path
        d="M7 1.5l1.4 3.6L12 6.5l-3.6 1.4L7 11.5 5.6 7.9 2 6.5l3.6-1.4L7 1.5z"
        fill="currentColor"
      />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden>
      <title>아이콘</title>
      <path d="M5 1.5v7M1.5 5h7" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" />
    </svg>
  );
}

/**
 * 마이크 아이콘 — 16px line + 받침대. active일 땐 살짝 펄스(녹화 중 시그널).
 */
function MicIcon({ active }: { active: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      role="img"
      aria-label={active ? "녹음 중" : "마이크"}
      className={active ? "animate-pulse" : ""}
    >
      <title>{active ? "녹음 중" : "마이크"}</title>
      <path
        d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5 11a7 7 0 0 0 14 0M12 18v3"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
      />
    </svg>
  );
}

function Spinner() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden
      className="animate-spin"
    >
      <title>아이콘</title>
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
      <path d="M14 8a6 6 0 0 0-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** 자유 문장에 "글로컬 영어" 같은 강의명이 포함되면 자동 매칭. */
function guessCourseId(title: string, courses: CourseOption[]): string | null {
  for (const c of courses) {
    if (title.includes(c.name)) return c.id;
    // 약식 매칭 — 강의명 첫 단어가 포함되면 (예: "글로컬 영어 I" → "글로컬")
    const first = c.name.split(/\s+/)[0];
    if (first && first.length >= 2 && title.includes(first)) return c.id;
  }
  return null;
}

function eventTimeInputValue(iso: string | null, allDay: boolean): string {
  if (!iso || !Number.isFinite(Date.parse(iso))) return "";
  const date = kstDateKey(iso);
  return allDay ? date : `${date}T${kstTimeLabel(iso)}`;
}

function kstInputToIso(input: string, allDayTime: string): string {
  if (!input) return "";
  const local = input.includes("T") ? input : `${input}T${allDayTime}`;
  return `${local}:00+09:00`;
}

function computeDDay(iso: string): { label: string; tone: "urgent" | "warm" | "muted" } {
  const days = dateKeyToDayNumber(kstDateKey(iso)) - dateKeyToDayNumber(kstDateKey(new Date()));
  if (!Number.isFinite(days)) return { label: "", tone: "muted" };
  if (days === 0) return { label: "오늘", tone: "urgent" };
  if (days < 0) return { label: `D+${-days}`, tone: "muted" };
  const tone = days <= 3 ? "urgent" : days <= 7 ? "warm" : "muted";
  return { label: `D-${days}`, tone };
}

function formatDateKey(dateKey: string): string {
  const { month, day, weekday } = kstParts(kstDateKeyToIso(dateKey, "12:00"));
  return `${month}월 ${day}일 ${WEEKDAY_SHORT[weekday]}요일`;
}

function formatWeekLine(startsAt: string): string {
  if (!Number.isFinite(Date.parse(startsAt))) return "요일 미정";
  const start = kstDateKey(startsAt);
  const a = kstParts(kstDateKeyToIso(start, "12:00"));
  const b = kstParts(kstDateKeyToIso(addDaysToDateKey(start, 6), "12:00"));
  const end = a.month === b.month ? `${b.day}일` : `${b.month}월 ${b.day}일`;
  return `${a.month}월 ${a.day}일 ~ ${end} 중 · 요일 미정`;
}

function formatMetaLine(startsAt: string, endsAt: string | null, allDay: boolean): string {
  if (!Number.isFinite(Date.parse(startsAt))) return "시작 날짜를 선택해 주세요";

  function formatDate(iso: string) {
    const { month, day, weekday } = kstParts(iso);
    return `${month}월 ${day}일 ${["일", "월", "화", "수", "목", "금", "토"][weekday]}`;
  }

  const date = formatDate(startsAt);
  const endDate = endsAt && kstDateKey(startsAt) !== kstDateKey(endsAt) ? formatDate(endsAt) : "";
  if (allDay) return endDate ? `${date} ~ ${endDate} · 종일` : `${date} · 종일`;
  const start = `${date} · ${kstTimeLabel(startsAt)}`;
  if (!endsAt) return start;
  const end = endDate ? `${endDate} · ${kstTimeLabel(endsAt)}` : kstTimeLabel(endsAt);
  return `${start} ~ ${end}`;
}

const EXAMPLES = [
  "다음 주 화요일 오후 3시 영어 과제",
  "내일 저녁 6시부터 10시까지 알바",
  "다음 주 금요일 기말고사 20%",
];

const EXAMPLE_PLACEHOLDER = EXAMPLES.join("\n");
