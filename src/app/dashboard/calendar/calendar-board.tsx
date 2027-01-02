"use client";

import {
  ArrowDownUp,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Mic,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ask } from "@/components/ask";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ContextMenu, type ContextMenuItem, useContextMenu } from "@/components/context-menu";
import ui from "@/components/group.module.css";
import { Modal } from "@/components/modal";
import { Popover } from "@/components/popover";
import {
  calendarEventBackground,
  calendarEventInk,
  calendarEventSurface,
  eventColor,
  KIND_FALLBACK_COLOR,
} from "@/lib/calendar-event-style";
import {
  resolveSingleEventTimes,
  shiftEndWithStart,
  validateEventRange,
} from "@/lib/calendar-event-time";
import {
  CALENDAR_LAYERS,
  type CalendarLayer,
  calendarLayerOf,
  parseCalendarLayers,
} from "@/lib/calendar-layers";
import {
  buildRepeatOccurrences,
  type CalendarRepeatFrequency,
  calendarRepeatEndDates,
  calendarRepeatLabels,
  type EventChangeScope,
} from "@/lib/calendar-repetition";
import { clientErrorMessage } from "@/lib/client-error";
import type { EventView } from "@/lib/data/events";
import { inferEventKind } from "@/lib/event-parse";
import {
  formatEventCompact,
  formatEventHeading,
  leadingWords,
  splitBalancedWords,
} from "@/lib/format-event";
import { isTopPanel, useDialogFocus } from "@/lib/hooks/use-dialog-focus";
import {
  addDaysToDateKey,
  dateKeyToDayNumber,
  kstDateKey,
  kstDateKeyToIso,
  kstParts,
  kstTimeLabel,
  startOfWeekDateKey,
  weekdayOfDateKey,
} from "@/lib/kst";
import { particle } from "@/lib/particle";
import { useIsDark } from "../use-mobile";
import { type AcademicCalendarInfo, AcademicCalendarStatus } from "./academic-calendar-status";
import { AcademicCalendarSubmit } from "./academic-calendar-submit";
import { type DraftSaveResult, EventAIDraftPanel } from "./ai-draft-panel";
import { AiEntryCard } from "./ai-entry-card";
import { AGENDA_DAYS, AgendaView } from "./calendar-agenda";
import { CalendarLinksDialog } from "./calendar-links-dialog";
import { CalendarSearchDialog } from "./calendar-search-dialog";
import { isStudyEvent, studyAction, studyTargetTime } from "./calendar-study";
import { EventColorField } from "./event-color-field";
import { EventConflictNotice } from "./event-conflict-notice";
import { ReminderField } from "./reminder-field";
import { DayView } from "./views/day-view";
import { EventSpanGrid } from "./views/shared/event-span-grid";
import {
  eventDateRange,
  eventDisplayDateKeys,
  eventTimeOnDay,
  layoutEventSpans,
  startOfWeekKst,
} from "./views/shared/time-grid";
import { WeekView } from "./views/week-view";
import { YearView } from "./views/year-view";

/**
 * SSR과 client 첫 paint를 일치시키기 위한 mount 플래그.
 * D-N 계산처럼 `new Date()`에 의존하는 라벨은 mounted === false 동안 빈 문자열을 렌더해
 * hydration mismatch (#418) 를 막는다.
 */
function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  return mounted;
}

/**
 * datetime-local input 값("2026-05-15T14:30")을 항상 KST(UTC+9)로 해석해서 ISO 반환.
 *
 * 이유: `new Date("2026-05-15T14:30")` 동작이 환경마다 다를 수 있고(historically UTC, modern은 로컬),
 * 또 사용자가 UTC 클라이언트(VPN·외국 거주)로 접속해도 시간표 입력은 한국 시간 기준이어야 자연스럽다.
 * 명시적으로 KST 해석하면 환경 독립적이고 서버 비교 로직(KST 기준)과도 일관.
 */
function localInputToKstIso(local: string): string {
  // local = "2026-05-15T14:30" 또는 "2026-05-15T14:30:00"
  const [datePart, timePart] = local.split("T");
  if (!datePart || !timePart) return new Date(local).toISOString(); // fallback
  const [y, mo, d] = datePart.split("-").map(Number);
  const [h, mi] = timePart.split(":").map(Number);
  // KST 시각 = UTC+9 → UTC ms = Date.UTC(...) - 9h
  const utcMs = Date.UTC(y, mo - 1, d, h, mi, 0) - 9 * 60 * 60 * 1000;
  return new Date(utcMs).toISOString();
}

/**
 * ISO datetime을 datetime-local input 값으로 (KST 시각으로 표시).
 */
function isoToKstLocalInput(iso: string): string {
  const ms = new Date(iso).getTime() + 9 * 60 * 60 * 1000;
  const kst = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${kst.getUTCFullYear()}-${pad(kst.getUTCMonth() + 1)}-${pad(kst.getUTCDate())}T${pad(kst.getUTCHours())}:${pad(kst.getUTCMinutes())}`;
}

export interface CourseOption {
  id: string;
  name: string;
  color: string | null;
}

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

interface MonthCell {
  date: Date;
  iso: string; // YYYY-MM-DD
  inMonth: boolean;
  isToday: boolean;
}

/** 일/주/월/년 단위 캘린더 보기. URL `?scale=`로 선택을 유지한다. */
export type CalendarScale = "day" | "week" | "month" | "year" | "agenda";

export function CalendarBoard({
  initialDate,
  monthEvents,
  academicInfo,
  upcoming,
  kindLabel,
  courses,
}: {
  initialDate: string;
  monthEvents: EventView[];
  academicInfo?: AcademicCalendarInfo;
  upcoming: EventView[];
  kindLabel: Record<EventView["kind"], string>;
  courses: CourseOption[];
}) {
  const router = useRouter();
  const isDark = useIsDark();
  const searchParams = useSearchParams();
  // URL에 scale이 명시됐는지 — 명시 안 됐을 때만 모바일 자동 week 전환을 적용한다.
  const scaleInUrl = searchParams.get("scale");
  const scaleExplicit =
    scaleInUrl === "day" ||
    scaleInUrl === "week" ||
    scaleInUrl === "month" ||
    scaleInUrl === "year" ||
    scaleInUrl === "agenda";
  const initialScale: CalendarScale = scaleExplicit ? (scaleInUrl as CalendarScale) : "month";
  // scale 토글 부활 (2026-05-23) — 일/주/월 3옵션 (년은 식갑 숨김).
  // URL ?scale= 동기화로 새로고침·외부 진입 모두 유지.
  const [scale, setScaleState] = useState<CalendarScale>(initialScale);
  const [linksOpen, setLinksOpen] = useState(false);
  const [agendaKindFilter, setAgendaKindFilter] = useState("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  function setScale(next: CalendarScale, explicitFocusDate?: string) {
    if (explicitFocusDate) {
      setFocusDate(explicitFocusDate);
    } else if (next !== "month" && next !== "year" && (scale === "month" || scale === "year")) {
      const fallback =
        scale === "month"
          ? dateInViewedMonth
          : focusDate.startsWith(`${view.year}-`)
            ? focusDate
            : `${view.year}-01-01`;
      setFocusDate(fallback);
    }
    if ((next === "month" || next === "year") && scale !== "month" && scale !== "year") {
      const [year, month] = focusDate.split("-").map(Number);
      setView({ year, month: month - 1 });
    }
    setScaleState(next);
    setSelected(null);
    setSelectedDate(null);
    setSelectedAnchor(null);
    const params = new URLSearchParams(window.location.search);
    params.set("scale", next);
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : "?");
  }

  const layers = parseCalendarLayers(searchParams.get("layers"), searchParams.get("view"));
  const allLayers = !searchParams.has("layers") && searchParams.get("view") !== "timetable";
  const viewMode = layers.length === 1 && layers[0] === "timetable" ? "timetable" : "all";
  const targetDate = searchParams.get("date");
  const safeDate =
    targetDate &&
    Number.isFinite(dateKeyToDayNumber(targetDate)) &&
    addDaysToDateKey(targetDate, 0) === targetDate
      ? targetDate
      : initialDate;
  const [focusDate, setFocusDate] = useState(safeDate);
  const [todayKey, setTodayKey] = useState(initialDate);
  const [currentTime, setCurrentTime] = useState(() => Date.parse(kstDateKeyToIso(initialDate)));
  useEffect(() => {
    const update = () => {
      const instant = Date.now();
      setTodayKey(kstDateKey(instant));
      setCurrentTime(instant);
    };
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, []);
  function updateLayers(next: CalendarLayer[] | null) {
    const params = new URLSearchParams(window.location.search);
    if (params.get("view") === "timetable") params.delete("view");
    if (next) params.set("layers", next.join(","));
    else params.delete("layers");
    const query = params.toString();
    window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
    setSelected(null);
    setSelectedAnchor(null);
  }
  const [view, setView] = useState(() => {
    const [year, month] = safeDate.split("-").map(Number);
    return { year, month: month - 1 };
  });
  const [selected, setSelected] = useState<EventView | null>(null);
  /** 일정 칩 클릭 시 popover가 자리 잡을 anchor rect. 데스크톱 popover 전용. */
  const [selectedAnchor, setSelectedAnchor] = useState<DOMRect | null>(null);
  const [editFromMenu, setEditFromMenu] = useState(false);
  /** 데스크톱(md+) 미디어쿼리 — popover vs bottom sheet 분기 */
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    setIsDesktop(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  /** Laptop width (lg+) — the month view has a side column there; narrower screens list the
   *  picked day under the grid instead, so tapping a day picks it rather than opening a popover. */
  const [isWide, setIsWide] = useState(false);
  /** A tall window holds five titles a day; a lower one keeps three, so the month still fits. */
  const [isTall, setIsTall] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-height: 1000px)");
    setIsTall(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsTall(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    setIsWide(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsWide(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Phones open on the month view too (2026-12-06 plan): short titles sit in the cells and the
  // chosen day's events stay listed under the grid, so nothing needs a tap to be read.
  // The grabber under the grid folds it to one week to give the list more room.
  const [weekFolded, setWeekFolded] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  // The year tab is hidden on phones; an old ?scale=year link falls back to the month view there.
  useEffect(() => {
    if (scale === "year" && window.matchMedia("(max-width: 639px)").matches) setScaleState("month");
  }, [scale]);
  const [creating, setCreating] = useState(false);
  const [saveNotice, setSaveNotice] = useState("");
  /** Start time of a just-added event, waiting for the week/day grid to scroll to it. */
  const [scrollMinute, setScrollMinute] = useState<number | null>(null);
  const clearScrollMinute = useCallback(() => setScrollMinute(null), []);
  // 날짜 셀 클릭 시 그 날의 일정을 우측에 모아 봄. 일정 클릭이 우선이면 selected가 덮어씀.
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  // 새 일정 추가 시 prefill할 날짜 (YYYY-MM-DD). null이면 기본 오늘.
  const [createPrefillDate, setCreatePrefillDate] = useState<string | null>(null);
  // 드래그로 선택한 종료 날짜 (start와 다르면 end). 단일 클릭이면 null.
  const [createPrefillEndDate, setCreatePrefillEndDate] = useState<string | null>(null);
  // 주/일 뷰의 빈 시간 클릭 시 그 시간으로 바로 새 일정 시작.
  const [createPrefillMinute, setCreatePrefillMinute] = useState<number | null>(null);

  // 서버 props를 내부 state로 미러링 — optimistic 제거/수정 즉시 반영하기 위함.
  // 서버에서 새 props 도착 시(router.refresh 등) sync.
  const [monthState, setMonthState] = useState(monthEvents);
  const [upcomingState, setUpcomingState] = useState(upcoming);
  useEffect(() => {
    setMonthState((previous) => mergeEventsById(previous, monthEvents));
  }, [monthEvents]);
  useEffect(() => setUpcomingState(upcoming), [upcoming]);

  // 우클릭/long-press 컨텍스트 메뉴 — 칩이든 inspector든 어디서든 열 수 있게
  // board 레벨에 한 개의 state로 모음. 메뉴 항목은 ctxEvent로 동적 생성.
  const ctx = useContextMenu();
  const [ctxEvent, setCtxEvent] = useState<EventView | null>(null);
  const [pendingDeletion, setPendingDeletion] = useState<{
    event: EventView;
    scope: EventChangeScope;
  } | null>(null);

  // 빈 셀에서 드래그로 새 일정 범위 선택. mousedown 셀 → mousemove하며 같은 그리드 안의
  // 다른 셀들로 확장 → mouseup 시 모든 셀 iso가 dragRange에 담겨있다. 그 범위를 시작/끝
  // 날짜로 새 일정 modal 열 때 prefill로 넘긴다.
  const [dragStartIso, setDragStartIso] = useState<string | null>(null);
  const [dragEndIso, setDragEndIso] = useState<string | null>(null);
  const dragRangeIsoSet = useMemo(() => {
    if (!dragStartIso || !dragEndIso) return new Set<string>();
    const a = dragStartIso;
    const b = dragEndIso;
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    const out = new Set<string>();
    let cur = lo;
    // 단순 문자열 비교 가능 (YYYY-MM-DD ISO)
    while (cur <= hi) {
      out.add(cur);
      cur = addDaysToDateKey(cur, 1);
    }
    return out;
  }, [dragStartIso, dragEndIso]);

  function beginDrag(iso: string) {
    setDragStartIso(iso);
    setDragEndIso(iso);
  }
  function extendDrag(iso: string) {
    if (!dragStartIso) return; // mousedown 없이 mouseenter만 들어오는 경우 무시
    setDragEndIso(iso);
  }
  const endDrag = useCallback(() => {
    if (!dragStartIso || !dragEndIso) {
      setDragStartIso(null);
      setDragEndIso(null);
      return;
    }
    const a = dragStartIso;
    const b = dragEndIso;
    setDragStartIso(null);
    setDragEndIso(null);
    // 같은 셀에서 시작·종료한 단순 클릭이면 새 일정 모달 X (그건 셀 선택임)
    if (a === b) return;
    const [lo, hi] = a <= b ? [a, b] : [b, a];
    setCreatePrefillDate(lo);
    setCreatePrefillEndDate(hi);
    setCreatePrefillMinute(null);
    setCreating(true);
  }, [dragEndIso, dragStartIso]);

  // window mouseup으로 드래그 cancel 보장 — 사용자가 셀 밖에서 떼도 정리
  useEffect(() => {
    if (!dragStartIso) return;
    function onUp() {
      // 현재 dragEnd 그대로 endDrag 호출하면 같은 셀 == 클릭이라 무시됨 → 좋음
      endDrag();
    }
    window.addEventListener("mouseup", onUp);
    return () => window.removeEventListener("mouseup", onUp);
  }, [dragStartIso, endDrag]);

  function openEventMenu(event: EventView, position: { x: number; y: number }) {
    setCtxDateIso(null);
    setCtxEvent(event);
    ctx.openAt(position);
  }

  /** 클라 state에서 즉시 제거 — 서버 응답 도착 전 화면 갱신용. */
  function removeFromState(predicate: (e: EventView) => boolean) {
    setMonthState((prev) => prev.filter((e) => !predicate(e)));
    setUpcomingState((prev) => prev.filter((e) => !predicate(e)));
  }

  /** 클라 state에서 부분 수정 즉시 반영. */
  function patchInState(target: EventView, patch: Partial<EventView>) {
    const apply = (event: EventView) => {
      if (event.id === target.id) return { ...event, ...patch };
      if (patch.courseColor !== undefined && event.courseId === target.courseId)
        return { ...event, courseColor: patch.courseColor };
      return event;
    };
    setMonthState((prev) => prev.map(apply));
    setUpcomingState((prev) => prev.map(apply));
  }

  async function quickDelete(ev: EventView, scope: EventChangeScope) {
    if (ev.academicSource) return;
    // 옵티미스틱: 같은 강의·요일·시·분의 모든 회차를 미리 제거 (UTC 아닌 KST 기준)
    const targetIds = new Set<string>([ev.id]);
    if (ev.repeatGroupId && scope !== "this") {
      for (const other of [...monthState, ...upcomingState]) {
        if (
          other.repeatGroupId === ev.repeatGroupId &&
          (scope === "all" || (other.repeatIndex ?? -1) >= (ev.repeatIndex ?? 0))
        ) {
          targetIds.add(other.id);
        }
      }
    }
    if (scope === "all" && ev.kind === "class" && ev.courseId) {
      const evDate = new Date(ev.startsAt);
      const evKst = new Date(evDate.getTime() + 9 * 60 * 60 * 1000);
      for (const other of monthState) {
        if (other.id === ev.id) continue;
        if (other.kind !== "class" || other.courseId !== ev.courseId) continue;
        const otherKst = new Date(new Date(other.startsAt).getTime() + 9 * 60 * 60 * 1000);
        if (
          otherKst.getUTCDay() === evKst.getUTCDay() &&
          otherKst.getUTCHours() === evKst.getUTCHours() &&
          otherKst.getUTCMinutes() === evKst.getUTCMinutes()
        ) {
          targetIds.add(other.id);
        }
      }
    }
    const snapshotMonth = monthState;
    const snapshotUpcoming = upcomingState;
    setSaveNotice("");
    removeFromState((e) => targetIds.has(e.id));
    if (selected && targetIds.has(selected.id)) setSelected(null);

    try {
      const res = await fetch(`/api/events/${ev.id}?scope=${scope}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "일정을 삭제하지 못했어요.");
      setSaveNotice("일정을 지웠어요.");
      refreshCalendar();
    } catch (error) {
      setMonthState(snapshotMonth);
      setUpcomingState(snapshotUpcoming);
      setSaveNotice(clientErrorMessage(error, "일정을 삭제하지 못했어요."));
    }
  }

  /** Push a one-off personal event by whole days, keeping its time and length. */
  const movingIds = useRef(new Set<string>());
  async function moveEventByDays(ev: EventView, days: number) {
    // One move at a time per event, so a second tap never starts from the old date.
    if (movingIds.current.has(ev.id)) return;
    movingIds.current.add(ev.id);
    const shift = days * 86_400_000;
    const startsAt = new Date(Date.parse(ev.startsAt) + shift).toISOString();
    const endsAt = ev.endsAt ? new Date(Date.parse(ev.endsAt) + shift).toISOString() : null;
    patchInState(ev, { startsAt, endsAt });
    if (selected?.id === ev.id) setSelected({ ...ev, startsAt, endsAt });
    try {
      const res = await fetch(`/api/events/${ev.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ starts_at: startsAt, ends_at: endsAt }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "일정을 옮기지 못했어요.");
      const { month, day } = kstParts(startsAt);
      setSaveNotice(
        `"${ev.title}"${particle(ev.title, "을", "를")} ${month}월 ${day}일로 옮겼어요.`,
      );
      refreshCalendar();
    } catch (error) {
      // Undo only this event; other changes made meanwhile stay.
      patchInState(ev, { startsAt: ev.startsAt, endsAt: ev.endsAt });
      setSelected((current) =>
        current?.id === ev.id ? { ...current, startsAt: ev.startsAt, endsAt: ev.endsAt } : current,
      );
      setSaveNotice(clientErrorMessage(error, "일정을 옮기지 못했어요."));
    } finally {
      movingIds.current.delete(ev.id);
    }
  }

  /** Copy a personal event to the same time; repeats are not copied. */
  const duplicatingIds = useRef(new Set<string>());
  async function duplicateEvent(ev: EventView) {
    // A second tap before the answer would create a second copy.
    if (duplicatingIds.current.has(ev.id)) return;
    duplicatingIds.current.add(ev.id);
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          request_id: crypto.randomUUID(),
          course_id: ev.courseId,
          kind: ev.kind,
          title: ev.title,
          notes: ev.notes,
          // The database answers with "+00:00"; the API takes only "Z".
          starts_at: new Date(ev.startsAt).toISOString(),
          ends_at: ev.endsAt && new Date(ev.endsAt).toISOString(),
          all_day: ev.allDay,
          // The copy must not count toward the grade a second time.
          weight_percent: null,
          location: ev.location,
          reminder_minutes: ev.reminderMinutes,
          ...(ev.color ? { color: ev.color } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error ?? "일정을 복제하지 못했어요.");
      setSaveNotice(`"${ev.title}"${particle(ev.title, "을", "를")} 복제했어요.`);
      refreshCalendar();
    } catch (error) {
      setSaveNotice(clientErrorMessage(error, "일정을 복제하지 못했어요."));
    } finally {
      duplicatingIds.current.delete(ev.id);
    }
  }

  function quickActionsFor(target: EventView): ContextMenuItem[] {
    return [
      { label: "하루 뒤로", onClick: () => void moveEventByDays(target, 1) },
      { label: "일주일 뒤로", onClick: () => void moveEventByDays(target, 7) },
      { label: "복제", onClick: () => void duplicateEvent(target) },
    ];
  }

  // 우클릭 대상이 일정인지(ctxEvent), 빈 셀인지(ctxDateIso)에 따라 메뉴 항목 달라짐
  const [ctxDateIso, setCtxDateIso] = useState<string | null>(null);

  const ctxItems: ContextMenuItem[] = ctxEvent
    ? (() => {
        const recurring = ctxEvent.kind === "class" && !!ctxEvent.courseId;
        const target = ctxEvent;
        const movable = isQuickMovable(target);
        const items: ContextMenuItem[] = [
          {
            label: "수정",
            onClick: () => {
              openEventDetails(target, new DOMRect(ctx.state.pos.x, ctx.state.pos.y, 1, 1));
              setEditFromMenu(true);
            },
          },
          ...(movable ? quickActionsFor(target) : []),
          {
            label: "삭제",
            destructive: true,
            onClick: () => setPendingDeletion({ event: ctxEvent, scope: "this" }),
          },
        ];
        if (recurring) {
          items.push({
            label: "학기 전체 회차 삭제",
            destructive: true,
            onClick: () => setPendingDeletion({ event: ctxEvent, scope: "all" }),
          });
        }
        return items;
      })()
    : ctxDateIso
      ? [
          {
            label: "이 날에 일정 추가",
            onClick: () => {
              setCreatePrefillDate(ctxDateIso);
              setCreatePrefillEndDate(null);
              setCreatePrefillMinute(null);
              setCreating(true);
            },
          },
          {
            label: "이 날 일정 보기",
            onClick: () => {
              openDaySchedule(ctxDateIso, new DOMRect(ctx.state.pos.x, ctx.state.pos.y, 1, 1));
            },
          },
        ]
      : [];

  const cells = useMemo(() => buildMonthCells(view.year, view.month, todayKey), [view, todayKey]);
  const visibleRange = useMemo(() => {
    if (scale === "year") {
      return {
        from: `${view.year}-01-01`,
        to: `${view.year + 1}-01-01`,
      };
    }
    if (scale === "month") {
      return {
        from: cells[0]?.iso ?? monthStartDateKey(view.year, view.month),
        to: addDaysToDateKey(cells[cells.length - 1].iso, 1),
      };
    }
    if (scale === "week") {
      const from = startOfWeekDateKey(focusDate);
      return { from, to: addDaysToDateKey(from, 7) };
    }
    return {
      from: focusDate,
      to: addDaysToDateKey(focusDate, scale === "agenda" ? AGENDA_DAYS : 1),
    };
  }, [cells, focusDate, scale, view.month, view.year]);
  const focusedMonthStart = monthStartDateKey(view.year, view.month);
  const dateInViewedMonth =
    focusDate.slice(0, 7) === focusedMonthStart.slice(0, 7) ? focusDate : focusedMonthStart;
  const [rangeLoading, setRangeLoading] = useState(false);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const rangeRequest = useRef<AbortController | null>(null);

  const loadVisibleRange = useCallback(async () => {
    rangeRequest.current?.abort();
    const controller = new AbortController();
    rangeRequest.current = controller;
    const { signal } = controller;
    setRangeLoading(true);
    setRangeError(null);
    try {
      const params = new URLSearchParams({
        from: kstDateKeyToIso(visibleRange.from),
        to: kstDateKeyToIso(visibleRange.to),
      });
      const response = await fetch(`/api/events?${params.toString()}`, { signal });
      const json = (await response.json().catch(() => null)) as
        | { ok: true; events: EventView[] }
        | { ok: false; error: string }
        | null;
      if (signal.aborted) return;
      if (!response.ok || !json?.ok) {
        setRangeError(json && !json.ok ? json.error : "일정을 불러오지 못했어요.");
        return;
      }
      setMonthState((previous) =>
        replaceEventsInRange(previous, json.events, visibleRange.from, visibleRange.to),
      );
    } catch {
      if (signal.aborted) return;
      setRangeError("일정을 불러오지 못했어요. 잠시 후 다시 시도해주세요.");
    } finally {
      if (!signal.aborted) setRangeLoading(false);
    }
  }, [visibleRange.from, visibleRange.to]);

  useEffect(() => {
    void loadVisibleRange();
    return () => rangeRequest.current?.abort();
  }, [loadVisibleRange]);
  const monthLabel = useMemo(() => {
    if (scale === "year") return `${view.year}년`;
    if (scale === "month") return `${view.year}년 ${view.month + 1}월`;
    const [year, month, day] = focusDate.split("-").map(Number);
    if (scale === "day") return `${year}년 ${month}월 ${day}일`;
    if (scale === "agenda") {
      const [endYear, endMonth, endDay] = addDaysToDateKey(focusDate, AGENDA_DAYS - 1)
        .split("-")
        .map(Number);
      return endYear === year
        ? `${year}년 ${month}월 ${day}일 – ${endMonth}월 ${endDay}일`
        : `${year}년 ${month}월 ${day}일 – ${endYear}년 ${endMonth}월 ${endDay}일`;
    }
    // 주 뷰: 주 시작일 ~ 끝일
    const startKey = startOfWeekDateKey(focusDate);
    const endKey = addDaysToDateKey(startKey, 6);
    const [startYear, startMonth, startDay] = startKey.split("-").map(Number);
    const [endYear, endMonth, endDay] = endKey.split("-").map(Number);
    if (startMonth === endMonth) {
      return `${startYear}년 ${startMonth}월 ${startDay}–${endDay}일`;
    }
    return endYear === startYear
      ? `${startYear}년 ${startMonth}월 ${startDay}일 – ${endMonth}월 ${endDay}일`
      : `${startYear}년 ${startMonth}월 ${startDay}일 – ${endYear}년 ${endMonth}월 ${endDay}일`;
  }, [scale, view, focusDate]);

  // Phones get a compact title that fits beside the controls without an ellipsis: the year
  // goes when it is this year, ranges shorten to "12월 6–12" / "12.28–1.3", and the list
  // view names only its first day.
  const phoneTitle = useMemo(() => {
    const thisYear = Number(todayKey.slice(0, 4));
    if (scale === "year") return `${view.year}년`;
    if (scale === "month")
      return view.year === thisYear
        ? `${view.month + 1}월`
        : `${view.year % 100}년 ${view.month + 1}월`;
    const [year, month, day] = focusDate.split("-").map(Number);
    if (scale === "day" || scale === "agenda")
      return year === thisYear ? `${month}월 ${day}일` : `${year % 100}.${month}.${day}`;
    const startKey = startOfWeekDateKey(focusDate);
    const [startYear, startMonth, startDay] = startKey.split("-").map(Number);
    const [endYear, endMonth, endDay] = addDaysToDateKey(startKey, 6).split("-").map(Number);
    if (startYear !== endYear) return `${startMonth}.${startDay}–${endMonth}.${endDay}`;
    const end = startMonth === endMonth ? `${endDay}` : `${endMonth}.${endDay}`;
    // Another year reads "27.1.3–9", like the day view, so the title still fits.
    if (startYear !== thisYear) return `${startYear % 100}.${startMonth}.${startDay}–${end}`;
    return startMonth === endMonth
      ? `${startMonth}월 ${startDay}–${end}`
      : `${startMonth}.${startDay}–${end}`;
  }, [scale, view, focusDate, todayKey]);

  const layerKey = layers.join(",");
  const visibleEvents = useMemo(() => {
    const enabled = new Set(layerKey.split(","));
    return monthState.filter((event) => enabled.has(calendarLayerOf(event)));
  }, [monthState, layerKey]);

  // 날짜 → 이벤트 그룹
  const byDate = useMemo(() => {
    const map = new Map<string, EventView[]>();
    for (const e of visibleEvents) {
      for (const key of eventDisplayDateKeys(e)) {
        const list = map.get(key) ?? [];
        list.push(e);
        map.set(key, list);
      }
    }
    return map;
  }, [visibleEvents]);

  // Up to three upcoming exams/deadlines: the nearest one alone can hide an exam two days later.
  const upcomingStudy = visibleEvents
    .filter((event) => {
      if (!event.confirmed || !isStudyEvent(event)) return false;
      const target = studyTargetTime(event);
      return event.allDay ? kstDateKey(target) >= todayKey : Date.parse(target) >= currentTime;
    })
    .sort((a, b) => Date.parse(studyTargetTime(a)) - Date.parse(studyTargetTime(b)))
    .map((event) => ({
      event,
      daysLeft:
        dateKeyToDayNumber(kstDateKey(studyTargetTime(event))) - dateKeyToDayNumber(todayKey),
    }))
    .filter(({ daysLeft }) => daysLeft < AGENDA_DAYS)
    .slice(0, 3);

  function navigate(delta: number) {
    if (scale === "year") {
      setView((prev) => ({ year: prev.year + delta, month: prev.month }));
      return;
    }
    if (scale === "month") {
      setView((prev) => {
        const m = prev.month + delta;
        const year = prev.year + Math.floor(m / 12);
        const month = ((m % 12) + 12) % 12;
        return { year, month };
      });
      return;
    }
    const step = delta * (scale === "day" ? 1 : scale === "agenda" ? AGENDA_DAYS : 7);
    setFocusDate(addDaysToDateKey(focusDate, step));
  }

  // Keyboard shortcuts (desktop): T today, ←/→ previous/next, N new event, D/W/M/Y/A views.
  // Read through a ref so the single listener always sees the latest state.
  const shortcutRef = useRef<(event: KeyboardEvent) => void>(() => {});
  shortcutRef.current = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.repeat) return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.closest("input,textarea,select,[role='tablist'],[role='radiogroup'],[role='menu']"))
    )
      return;
    // Single-key shortcuts work only while focus is inside the calendar (WCAG 2.1.4); clicking
    // anywhere in it focuses the root, so nothing fires from stray keys elsewhere on the page.
    if (!(target instanceof HTMLElement) || !target.closest("[data-calendar-shortcuts]")) return;
    if (
      creating ||
      searchOpen ||
      linksOpen ||
      datePickerOpen ||
      selected ||
      selectedDate ||
      ctx.state.open ||
      document.querySelector('[aria-modal="true"]')
    )
      return;
    // The typed Latin letter wins (Dvorak, Colemak); with the Korean layout on, T arrives as
    // "ㅅ", so fall back to the physical key.
    const typed = /^[a-zA-Z]$/.test(event.key) ? event.key.toLowerCase() : null;
    const physical = /^Key([A-Z])$/.exec(event.code)?.[1]?.toLowerCase();
    const key = typed ?? physical ?? event.key;
    const scales: Record<string, CalendarScale> = {
      d: "day",
      w: "week",
      m: "month",
      y: "year",
      a: "agenda",
    };
    if (key === "ArrowLeft" || key === "ArrowRight") {
      // Arrows belong to buttons and lists that use them; only the calendar root pages it.
      if (!target.hasAttribute("data-calendar-shortcuts")) return;
      navigate(key === "ArrowLeft" ? -1 : 1);
    } else if (key === "t") jumpToDate(kstDateKey(new Date()));
    else if (key === "n") openTextEntry();
    else if (scales[key]) {
      if (scales[key] === "year" && window.matchMedia("(max-width: 639px)").matches) return;
      setScale(scales[key]);
    } else return;
    event.preventDefault();
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => shortcutRef.current(event);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function jumpToDate(date: string) {
    if (!Number.isFinite(dateKeyToDayNumber(date))) return;
    const [year, month] = date.split("-").map(Number);
    setView({ year, month: month - 1 });
    setFocusDate(date);
    setSelected(null);
    setSelectedDate(null);
    setSelectedAnchor(null);
    setDatePickerOpen(false);
  }

  function openManualEntry(date: string) {
    setSelected(null);
    setSelectedDate(null);
    setSelectedAnchor(null);
    setSaveNotice("");
    setCreatePrefillDate(date);
    setCreatePrefillEndDate(null);
    setCreatePrefillMinute(null);
    setCreating(true);
  }

  function openDaySchedule(date: string, anchor: DOMRect) {
    setSelected(null);
    setSelectedDate(date);
    setSelectedAnchor(anchor);
  }

  function openEventDetails(event: EventView, anchor: DOMRect) {
    setSelected(event);
    setSelectedDate(null);
    setEditFromMenu(false);
    setSelectedAnchor(anchor);
  }

  function openTextEntry() {
    setSaveNotice("");
    setCreatePrefillDate(null);
    setCreatePrefillEndDate(null);
    setCreatePrefillMinute(null);
    setCreating(true);
  }

  function closeCreateForm() {
    setCreating(false);
    setCreatePrefillDate(null);
    setCreatePrefillEndDate(null);
    setCreatePrefillMinute(null);
  }

  // Async callbacks finish after the user may have paged away; reload the range shown then.
  const loadVisibleRangeRef = useRef(loadVisibleRange);
  loadVisibleRangeRef.current = loadVisibleRange;
  function refreshCalendar() {
    void loadVisibleRangeRef.current();
    router.refresh();
  }

  function handleEventsSaved({ startsAt, allDay, count, complete }: DraftSaveResult) {
    refreshCalendar();
    if (!complete) return;

    closeCreateForm();
    const date = kstDateKey(startsAt);
    const { year, month, day, hour, minute } = kstParts(startsAt);
    // Only the time grids scroll; other views must not keep a target for later.
    if (!allDay && (scale === "week" || scale === "day")) setScrollMinute(hour * 60 + minute);
    setFocusDate(date);
    setView({ year, month: month - 1 });
    if (!layers.includes("personal")) updateLayers([...layers, "personal"]);
    setSaveNotice(`${month}월 ${day}일에 일정 ${count}개를 캘린더에 추가했어요.`);
  }

  const academicStatus = academicInfo ? (
    <AcademicCalendarStatus
      info={academicInfo}
      onSchoolChange={() => {
        setMonthState((events) => events.filter((event) => !event.academicSource));
        void loadVisibleRange();
      }}
    />
  ) : null;

  return (
    <div data-calendar-shortcuts tabIndex={-1} className="outline-none">
      <section aria-busy={rangeLoading} className="fade-up fade-up-1 px-1 pb-3 pt-4 sm:p-0">
        <div className="flex items-center gap-0.5 sm:flex-wrap sm:gap-x-2 sm:gap-y-1.5">
          <h1
            className={`min-w-0 flex-1 leading-[1.2] font-bold ${scale === "week" ? "text-[17px] min-[380px]:text-[20px]" : "text-[22px] min-[380px]:text-[24px]"} text-[var(--color-apple-ink)] sm:flex-none sm:basis-full sm:text-[30px] lg:basis-auto`}
            style={{ letterSpacing: "-0.03em" }}
          >
            {/* Phones: the title is the date jump, so the top stays one row. */}
            <button
              type="button"
              aria-label={`${monthLabel}, 날짜로 이동`}
              aria-expanded={datePickerOpen}
              onClick={() => setDatePickerOpen((open) => !open)}
              className="-ml-1 inline-flex min-h-11 max-w-full items-center gap-0.5 rounded-lg px-1 sm:hidden"
            >
              <span className="min-w-0 truncate tabular-nums">{phoneTitle}</span>
              <ChevronDown
                size={16}
                aria-hidden
                className={`shrink-0 text-[var(--color-apple-muted)] transition-transform ${datePickerOpen ? "rotate-180" : ""}`}
              />
            </button>
            <span className="hidden sm:inline">{monthLabel}</span>
          </h1>
          <div className="flex shrink-0 items-center sm:ml-auto sm:gap-1">
            <NavButton onClick={() => navigate(-1)} aria-label={`이전 ${scaleLabel(scale)}`}>
              <ChevronLeft size={19} aria-hidden />
            </NavButton>
            <button
              type="button"
              onClick={() => jumpToDate(kstDateKey(new Date()))}
              title="오늘 (T)"
              className="order-first inline-flex h-11 items-center rounded-full px-3.5 text-sm wght-560 text-fg bg-group hover:opacity-80 sm:order-none sm:px-3"
            >
              오늘
            </button>
            <NavButton onClick={() => navigate(1)} aria-label={`다음 ${scaleLabel(scale)}`}>
              <ChevronRight size={19} aria-hidden />
            </NavButton>
            <button
              type="button"
              aria-label="저장한 일정 검색"
              onClick={() => setSearchOpen(true)}
              className="inline-flex h-11 w-9 items-center justify-center rounded-lg text-fg hover:bg-surface-strong sm:w-11"
            >
              <Search size={17} aria-hidden />
            </button>
            <button
              type="button"
              aria-label="날짜로 이동"
              aria-expanded={datePickerOpen}
              onClick={() => setDatePickerOpen((open) => !open)}
              className="hidden h-11 w-11 items-center justify-center rounded-lg text-fg hover:bg-surface-strong sm:inline-flex"
            >
              <CalendarDays size={18} aria-hidden />
            </button>
            <button
              type="button"
              aria-label="가져오기"
              onClick={() => setLinksOpen(true)}
              className="ml-1 hidden h-11 items-center justify-center gap-1.5 rounded-full bg-group px-4 text-sm wght-500 text-fg hover:bg-surface-strong sm:inline-flex"
            >
              <ArrowDownUp size={16} aria-hidden />
              <span aria-hidden>가져오기</span>
            </button>
            {/* Phones: one round add button; sentence entry opens first, manual form is inside. */}
            <button
              type="button"
              aria-label="일정 추가"
              onClick={openTextEntry}
              className="ml-1 inline-flex h-11 w-11 items-center justify-center rounded-full bg-action text-on-action transition-opacity hover:opacity-90 sm:hidden"
            >
              <Plus size={20} aria-hidden />
            </button>
          </div>
          <button
            type="button"
            onClick={() =>
              openManualEntry(scale === "month" || scale === "year" ? dateInViewedMonth : focusDate)
            }
            className="hidden min-h-[42px] items-center gap-1.5 rounded-full bg-action px-5 text-sm wght-500 text-on-action transition-opacity hover:opacity-90 sm:inline-flex"
          >
            <Plus size={16} aria-hidden /> 일정 추가
          </button>
        </div>
        {datePickerOpen && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[20px] bg-group px-4 py-2">
            <label htmlFor="calendar-date-jump" className="text-sm wght-560 text-fg">
              이동할 날짜
            </label>
            <input
              id="calendar-date-jump"
              type="date"
              value={scale === "month" || scale === "year" ? dateInViewedMonth : focusDate}
              min="1900-01-01"
              max="9998-12-31"
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (value && event.currentTarget.validity.valid) jumpToDate(value);
              }}
              className="min-h-11 max-w-full rounded-[14px] bg-tile px-3 text-fg"
            />
          </div>
        )}

        <p
          role="status"
          className="mt-2 text-sm wght-500 text-[var(--color-apple-ink)] empty:sr-only"
        >
          {saveNotice}
        </p>

        {/* Phones: view switch plus one filter button; the layer chips move into a sheet. */}
        <div className="mt-1 flex items-center gap-2 sm:mt-3 sm:flex-wrap sm:justify-between lg:gap-3">
          <ScaleToggle scale={scale} onChange={setScale} />
          {/* One row on a wide screen, so the whole month fits under it. */}
          <div className="hidden sm:block lg:order-last">
            <LayerFilters selected={layers} all={allLayers} onChange={updateLayers} />
          </div>
          <div className="hidden basis-full sm:block lg:min-w-0 lg:flex-1 lg:basis-0">
            <AiEntryCard onOpen={openTextEntry} />
          </div>
          <button
            type="button"
            aria-label={`표시할 일정 고르기, ${allLayers ? "모두 표시 중" : `${layers.length}종류 표시 중`}`}
            aria-expanded={filterSheetOpen}
            onClick={() => {
              setSelected(null);
              setSelectedDate(null);
              setFilterSheetOpen(true);
            }}
            className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-[14px] wght-500 sm:hidden ${
              allLayers
                ? "bg-group text-fg"
                : "bg-[var(--color-apple-action-soft,#f0f7ff)] text-[var(--color-apple-action)]"
            }`}
          >
            <SlidersHorizontal size={15} aria-hidden />
            {allLayers ? "모두" : `${layers.length}개`}
          </button>
        </div>
        {layers.length === 0 && (
          <p className="mt-2 text-xs text-fg-muted">표시할 일정 종류를 선택해 주세요.</p>
        )}

        {academicInfo?.school && academicInfo.submission && layers.includes("academic") && (
          <AcademicCalendarSubmit
            key={academicInfo.school.id}
            school={academicInfo.school.name}
            year={academicInfo.submission.year}
            events={academicInfo.submission.events}
            onSubmitted={() => void loadVisibleRange()}
          />
        )}

        {scale !== "agenda" && upcomingStudy.length > 0 && (
          <div
            className={`mt-3 items-center gap-1 rounded-full bg-group pl-2 pr-2 ${
              // Month view: the list under the grid (or the side column) carries deadlines.
              scale === "month" ? "hidden" : "flex"
            }`}
          >
            <ul
              aria-label="다가오는 시험과 마감"
              className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-1 [scrollbar-width:none]"
            >
              {upcomingStudy.map(({ event, daysLeft }) => {
                const soon = daysLeft <= 3;
                return (
                  <li
                    key={event.id}
                    className="hidden shrink-0 first:block md:[&:nth-child(2)]:block xl:block"
                  >
                    <button
                      type="button"
                      onClick={() => jumpToDate(kstDateKey(studyTargetTime(event)))}
                      className="inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-[13px] text-fg hover:bg-[var(--color-surface-cream)]"
                    >
                      <span
                        className={`text-[13px] wght-600 tabular-nums ${
                          soon ? "text-[var(--color-urgent-strong)]" : "text-fg"
                        }`}
                      >
                        {daysLeft === 0 ? "오늘" : `D-${daysLeft}`}
                      </span>
                      <span className="text-fg-muted">
                        {event.kind === "exam"
                          ? "시험"
                          : event.kind === "assignment"
                            ? "과제"
                            : "발표"}
                      </span>
                      <span>{formatEventCompact(event)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              onClick={() => {
                setAgendaKindFilter("study");
                setScale("agenda", todayKey);
              }}
              aria-label="시험과 마감 모아보기"
              className="inline-flex min-h-11 shrink-0 items-center px-2 text-[13px] wght-450 text-sub hover:underline"
            >
              <span aria-hidden className="mr-1 hidden sm:inline">
                시험과 마감
              </span>
              모아보기
            </button>
          </div>
        )}

        {rangeError && (
          <button
            type="button"
            onClick={() => void loadVisibleRange()}
            className="mt-3 min-h-11 text-left text-[13px] wght-560 text-[var(--color-urgent-strong)]"
          >
            {rangeError}{" "}
            <span className="whitespace-nowrap underline underline-offset-2">다시 불러오기</span>
          </button>
        )}

        <div>
          {/* The grid sits straight on the page, like the week on the home. */}
          <div className="mt-2 min-w-0">
            {scale === "month" && (
              <>
                <ul className="mt-3 grid grid-cols-7 text-[12px] text-[var(--color-apple-muted)] sm:text-[13px]">
                  {WEEKDAYS.map((d, index) => (
                    <li
                      key={d}
                      className={`pb-2 text-center ${index === 0 ? "text-[var(--color-urgent-strong)]" : ""}`}
                    >
                      {d}
                    </li>
                  ))}
                </ul>

                <section
                  aria-label="월간 달력"
                  className="grid"
                  style={
                    { touchAction: "pan-y", "--weeks": cells.length / 7 } as React.CSSProperties
                  }
                  onTouchCancel={() => {
                    swipeStart.current = null;
                  }}
                  onTouchStart={(touch) => {
                    const point = touch.touches[0];
                    swipeStart.current = point ? { x: point.clientX, y: point.clientY } : null;
                  }}
                  onTouchEnd={(touch) => {
                    const start = swipeStart.current;
                    const point = touch.changedTouches[0];
                    swipeStart.current = null;
                    if (!start || !point || isDesktop) return;
                    const dx = point.clientX - start.x;
                    const dy = point.clientY - start.y;
                    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                      if (weekFolded)
                        jumpToDate(addDaysToDateKey(dateInViewedMonth, dx < 0 ? 7 : -7));
                      else navigate(dx < 0 ? 1 : -1);
                    }
                    // Vertical moves stay page scrolling; folding lives on the grabber below.
                  }}
                >
                  {Array.from({ length: cells.length / 7 }, (_, index) => {
                    const week = cells.slice(index * 7, index * 7 + 7);
                    if (
                      weekFolded &&
                      !isDesktop &&
                      !week.some((cell) => cell.iso === dateInViewedMonth)
                    )
                      return null;
                    const dates = week.map((cell) => cell.iso);
                    const weekEvents = new Map(
                      week.flatMap((cell) =>
                        (byDate.get(cell.iso) ?? []).map((event) => [event.id, event] as const),
                      ),
                    );
                    const spans = layoutEventSpans(
                      [...weekEvents.values()].filter((event) => {
                        const { start, end } = eventDateRange(event);
                        return event.allDay || start !== end;
                      }),
                      dates,
                    ).filter((span) => span.lane < 2);
                    const spanRows = Math.max(0, ...spans.map((span) => span.lane + 1));
                    return (
                      <div
                        key={dates[0]}
                        className="relative grid grid-cols-7 border-t border-rule"
                      >
                        {week.map((cell, column) => {
                          const dayEvents = byDate.get(cell.iso) ?? [];
                          const shownSpans = new Set(
                            spans
                              .filter((span) => span.first <= column && span.last >= column)
                              .map((span) => span.event.id),
                          );
                          return (
                            <DayCell
                              key={cell.iso}
                              cell={cell}
                              events={dayEvents}
                              spanRows={spanRows}
                              shownSpans={shownSpans}
                              isSelected={
                                isWide
                                  ? selectedDate === cell.iso
                                  : dateInViewedMonth === cell.iso && cell.inMonth
                              }
                              interactiveEvents={isDesktop}
                              rows={isDesktop && isTall ? 5 : 3}
                              selectedEventId={selected?.id ?? null}
                              isInDragRange={dragRangeIsoSet.has(cell.iso)}
                              onSelectDay={(anchorRect) => {
                                if (!isWide) {
                                  // Phones and tablets: pick the day; its list sits below.
                                  if (cell.inMonth) setFocusDate(cell.iso);
                                  else jumpToDate(cell.iso);
                                  return;
                                }
                                if (dayEvents.length === 0) {
                                  openManualEntry(cell.iso);
                                  return;
                                }
                                openDaySchedule(cell.iso, anchorRect);
                              }}
                              onSelectEvent={openEventDetails}
                              onContextDay={(pos) => {
                                setCtxEvent(null);
                                setCtxDateIso(cell.iso);
                                ctx.bind.onContextMenu({
                                  preventDefault: () => {},
                                  stopPropagation: () => {},
                                  clientX: pos.x,
                                  clientY: pos.y,
                                } as unknown as React.MouseEvent);
                              }}
                              onContextEvent={openEventMenu}
                              onDragStart={() => beginDrag(cell.iso)}
                              onDragOver={() => extendDrag(cell.iso)}
                              onDragEnd={endDrag}
                            />
                          );
                        })}
                        <EventSpanGrid
                          view="month"
                          spans={spans}
                          dark={isDark}
                          compact={!isDesktop}
                          className={`absolute inset-x-0 z-[2] ${isDesktop ? "top-9" : "top-7"}`}
                          selectedId={selected?.id ?? ""}
                          onSelect={openEventDetails}
                          onContext={openEventMenu}
                        />
                      </div>
                    );
                  })}
                </section>
                <div className="lg:hidden">
                  <button
                    type="button"
                    aria-label="달력 전체 보기"
                    aria-expanded={!weekFolded}
                    onClick={() => setWeekFolded((folded) => !folded)}
                    className="-mb-2 flex h-11 w-full items-center justify-center md:hidden"
                  >
                    <span
                      aria-hidden
                      className="block h-1 w-9 rounded-[4px] bg-[var(--color-line-strong)]"
                    />
                  </button>
                  <PhoneDayList
                    dateKey={dateInViewedMonth}
                    events={byDate.get(dateInViewedMonth) ?? []}
                    nextDeadline={upcomingStudy[0] ?? null}
                    onSelectEvent={openEventDetails}
                    onAdd={() => openManualEntry(dateInViewedMonth)}
                    onJump={jumpToDate}
                    onShowDeadlines={() => {
                      setAgendaKindFilter("study");
                      setScale("agenda", todayKey);
                    }}
                  />
                </div>
              </>
            )}

            {scale === "week" && (
              <WeekView
                scrollToMinute={scrollMinute}
                onScrolledToMinute={clearScrollMinute}
                weekStart={startOfWeekKst(focusDate)}
                todayKey={todayKey}
                focusDate={focusDate}
                events={visibleEvents}
                viewMode={viewMode}
                onSelectDate={(date) => setScale("day", date)}
                onSelectEvent={openEventDetails}
                onSelectEmpty={(dateKey, minute) => {
                  // 상세가 열려 있으면 빈 시간 클릭은 "닫기"로 해석 — 추가 모달 안 띄움.
                  if (selected || selectedDate) {
                    setSelected(null);
                    setSelectedDate(null);
                    setSelectedAnchor(null);
                    return;
                  }
                  setCreatePrefillDate(dateKey);
                  setCreatePrefillEndDate(null);
                  setCreatePrefillMinute(minute);
                  setCreating(true);
                }}
              />
            )}

            {scale === "day" && (
              <DayView
                scrollToMinute={scrollMinute}
                onScrolledToMinute={clearScrollMinute}
                dateKey={focusDate}
                todayKey={todayKey}
                events={visibleEvents}
                viewMode={viewMode}
                onSelectEvent={openEventDetails}
                onSelectEmpty={(dateKey, minute) => {
                  // 상세가 열려 있으면 빈 시간 클릭은 "닫기"로 해석 — 추가 모달 안 띄움.
                  if (selected || selectedDate) {
                    setSelected(null);
                    setSelectedDate(null);
                    setSelectedAnchor(null);
                    return;
                  }
                  setCreatePrefillDate(dateKey);
                  setCreatePrefillEndDate(null);
                  setCreatePrefillMinute(minute);
                  setCreating(true);
                }}
              />
            )}

            {scale === "agenda" && (
              <AgendaView
                events={byDate}
                startDate={focusDate}
                today={todayKey}
                kindFilter={agendaKindFilter}
                onKindFilterChange={setAgendaKindFilter}
                loading={rangeLoading}
                onSelect={(event, anchor) => {
                  setSelected(event);
                  setSelectedAnchor(anchor);
                  setSelectedDate(null);
                }}
              />
            )}

            {scale === "year" && (
              <YearView
                year={view.year}
                todayIso={todayKey}
                events={visibleEvents}
                onSelectMonth={(y, m) => {
                  setView({ year: y, month: m });
                  setScale("month");
                }}
                onSelectDay={(dateKey) => {
                  setScale("day", dateKey);
                }}
              />
            )}
          </div>
          {scale === "month" && (
            <MonthAside
              dateKey={selectedDate ?? todayKey}
              events={byDate.get(selectedDate ?? todayKey) ?? []}
              upcoming={upcomingStudy}
              onSelectEvent={openEventDetails}
              onJump={jumpToDate}
              onShowAll={() => {
                setAgendaKindFilter("study");
                setScale("agenda", todayKey);
              }}
            />
          )}
          {academicInfo && layers.includes("academic") && (
            <div className="hidden sm:block">{academicStatus}</div>
          )}
        </div>
      </section>

      {/* 데스크톱: 칩 옆 popover. 모바일: bottom sheet.
          isDesktop으로 한쪽만 렌더 — popover portal이라 CSS hidden 안 먹음. */}
      {isDesktop ? (
        <>
          <Popover
            open={!!selected && !!selectedAnchor}
            anchorRect={selectedAnchor}
            onClose={() => {
              setSelected(null);
              setSelectedAnchor(null);
            }}
            width={360}
          >
            {selected && (
              <EventDetailPanel
                key={`${selected.id}:${editFromMenu}`}
                initialEditing={editFromMenu}
                event={selected}
                kindLabel={kindLabel}
                quickActions={isQuickMovable(selected) ? quickActionsFor(selected) : undefined}
                onClose={() => {
                  setSelected(null);
                  setSelectedAnchor(null);
                }}
                onRequestDelete={() => setPendingDeletion({ event: selected, scope: "this" })}
                onPatched={(patch) => {
                  patchInState(selected, patch);
                  setSelected((current) =>
                    current?.id === selected.id ? { ...current, ...patch } : current,
                  );
                  refreshCalendar();
                }}
              />
            )}
          </Popover>

          <Popover
            open={!!selectedDate && !selected && !!selectedAnchor}
            anchorRect={selectedAnchor}
            onClose={() => {
              setSelectedDate(null);
              setSelectedAnchor(null);
            }}
            width={360}
          >
            {selectedDate && (
              <DayDetailPanel
                dateIso={selectedDate}
                events={byDate.get(selectedDate) ?? []}
                kindLabel={kindLabel}
                onClose={() => {
                  setSelectedDate(null);
                  setSelectedAnchor(null);
                }}
                onSelectEvent={(e) => setSelected(e)}
                onAddOnDay={() => {
                  setCreatePrefillDate(selectedDate);
                  setCreatePrefillEndDate(null);
                  setCreatePrefillMinute(null);
                  setCreating(true);
                }}
              />
            )}
          </Popover>
        </>
      ) : (
        <CalendarInspector
          open={!!selected || (!!selectedDate && !selected)}
          onClose={() => {
            setSelected(null);
            setSelectedDate(null);
          }}
        >
          {selected && (
            <EventDetailPanel
              key={`${selected.id}:${editFromMenu}`}
              initialEditing={editFromMenu}
              event={selected}
              kindLabel={kindLabel}
              // Views without a context menu (touch, day/week lists) reach the moves here too.
              quickActions={isQuickMovable(selected) ? quickActionsFor(selected) : undefined}
              onClose={() => setSelected(null)}
              onRequestDelete={() => setPendingDeletion({ event: selected, scope: "this" })}
              onPatched={(patch) => {
                patchInState(selected, patch);
                setSelected((current) =>
                  current?.id === selected.id ? { ...current, ...patch } : current,
                );
                refreshCalendar();
              }}
            />
          )}
          {!selected && selectedDate && (
            <DayDetailPanel
              dateIso={selectedDate}
              events={byDate.get(selectedDate) ?? []}
              kindLabel={kindLabel}
              onClose={() => setSelectedDate(null)}
              onSelectEvent={(e) => setSelected(e)}
              onAddOnDay={() => {
                setCreatePrefillDate(selectedDate);
                setCreatePrefillEndDate(null);
                setCreatePrefillMinute(null);
                setCreating(true);
              }}
            />
          )}
        </CalendarInspector>
      )}

      {!isDesktop && (
        <CalendarInspector open={filterSheetOpen} onClose={() => setFilterSheetOpen(false)}>
          <div className="px-5 pb-6 pt-1">
            <p className="text-[17px] wght-600 text-[var(--color-apple-ink)]">표시할 일정</p>
            <div className="mt-3">
              <LayerFilters selected={layers} all={allLayers} onChange={updateLayers} />
            </div>
            {academicInfo && layers.includes("academic") && academicStatus}
            <button
              type="button"
              onClick={() => {
                setFilterSheetOpen(false);
                setLinksOpen(true);
              }}
              className="mt-4 flex min-h-12 w-full items-center gap-2 border-t border-[var(--color-line)] pt-3 text-left text-[15px] text-[var(--color-apple-ink)]"
            >
              <ArrowDownUp size={16} aria-hidden className="text-[var(--color-apple-muted)]" />
              가져오기
            </button>
          </div>
        </CalendarInspector>
      )}

      <CalendarLinksDialog open={linksOpen} onClose={() => setLinksOpen(false)} />
      {searchOpen && (
        <CalendarSearchDialog
          onClose={() => setSearchOpen(false)}
          onSelect={(event, anchor) => {
            const date = kstDateKey(event.startsAt);
            setSearchOpen(false);
            jumpToDate(date);
            setScale("day", date);
            openEventDetails(event, anchor);
          }}
        />
      )}

      <EventCreateForm
        open={creating}
        courses={courses}
        prefillDateIso={createPrefillDate}
        prefillEndDateIso={createPrefillEndDate}
        prefillMinute={createPrefillMinute}
        onClose={closeCreateForm}
        onSaved={handleEventsSaved}
      />

      <ContextMenu
        state={ctx.state}
        onClose={() => {
          ctx.close();
          setCtxEvent(null);
        }}
        items={ctxItems}
      />

      {pendingDeletion && (
        <CalendarDeleteDialog
          event={pendingDeletion.event}
          scope={pendingDeletion.scope}
          onScopeChange={(scope) => setPendingDeletion({ ...pendingDeletion, scope })}
          onClose={() => setPendingDeletion(null)}
          onConfirm={async () => {
            await quickDelete(pendingDeletion.event, pendingDeletion.scope);
            setPendingDeletion(null);
          }}
        />
      )}
    </div>
  );
}

/**
 * 일/주/월 스케일 토글 — segmented control (DESIGN §10 풀-라운드 pill 무분별 X 룰 준수).
 * rounded-md 컨테이너 + 활성만 흰 배경 + 작은 그림자.
 */
/**
 * Phone month: the picked day (today by default) stays listed under the grid, Apple Calendar
 * style, with the nearest exam or deadline folded into one line on top.
 */
function PhoneDayList({
  dateKey,
  events,
  nextDeadline,
  onSelectEvent,
  onAdd,
  onJump,
  onShowDeadlines,
}: {
  dateKey: string;
  events: EventView[];
  nextDeadline: { event: EventView; daysLeft: number } | null;
  onSelectEvent: (event: EventView, anchor: DOMRect) => void;
  onAdd: () => void;
  onJump: (dateKey: string) => void;
  onShowDeadlines: () => void;
}) {
  const isDark = useIsDark();
  const [, month, day] = dateKey.split("-").map(Number);
  const sorted = [...events].sort(
    (a, b) => Number(b.allDay) - Number(a.allDay) || a.startsAt.localeCompare(b.startsAt),
  );
  return (
    <section aria-label={`${month}월 ${day}일 일정`} className="pb-6 pt-5">
      {nextDeadline && (
        <div className="mb-5 flex items-center rounded-full bg-group pl-4 pr-1.5">
          <button
            type="button"
            onClick={() => onJump(kstDateKey(studyTargetTime(nextDeadline.event)))}
            className="flex min-h-12 min-w-0 flex-1 items-center gap-2 py-2 text-left text-[14px] leading-[1.35]"
          >
            <span
              className={`shrink-0 wght-600 tabular-nums ${
                nextDeadline.daysLeft <= 3 ? "text-[var(--color-urgent-strong)]" : "text-fg"
              }`}
            >
              {nextDeadline.daysLeft === 0 ? "오늘" : `D-${nextDeadline.daysLeft}`}
            </span>
            <span className="min-w-0 flex-1 break-keep text-fg">
              {STUDY_TAG[nextDeadline.event.kind]?.label ?? "마감"} {nextDeadline.event.title}
            </span>
          </button>
          <button
            type="button"
            onClick={onShowDeadlines}
            aria-label="시험과 마감 모아보기"
            className="inline-flex min-h-11 shrink-0 items-center px-3 text-[14px] text-sub"
          >
            모아보기
          </button>
        </div>
      )}
      <div className={ui.caption}>
        <h2>
          {month}월 {day}일 {WEEKDAYS[weekdayOfDateKey(dateKey)]}요일
        </h2>
        <button
          type="button"
          onClick={onAdd}
          aria-label={`${month}월 ${day}일에 일정 추가`}
          className="-mr-3 inline-flex h-11 w-11 items-center justify-center rounded-full text-fg"
        >
          <Plus size={20} aria-hidden />
        </button>
      </div>
      {sorted.length === 0 ? (
        <div className={ui.group}>
          <p className={ui.empty}>이날은 일정이 없어요</p>
        </div>
      ) : (
        <ul className="grid gap-2">
          {sorted.map((event) => {
            const tag = isStudyEvent(event) ? STUDY_TAG[event.kind] : null;
            const { start } = eventDateRange(event);
            const showsRange = !event.allDay && start === dateKey && event.endsAt;
            const detail = [
              event.location,
              event.kind === "class" ? null : event.courseName,
            ].filter(Boolean);
            return (
              <li key={event.id}>
                <button
                  type="button"
                  onClick={(pointer) =>
                    onSelectEvent(event, pointer.currentTarget.getBoundingClientRect())
                  }
                  className="flex min-h-16 w-full items-start gap-4 rounded-[20px] px-4 py-3.5 text-left"
                  style={calendarEventSurface(event, isDark)}
                >
                  <span className="w-12 shrink-0 text-[15px] leading-[21px] wght-620 tabular-nums">
                    {event.allDay ? "종일" : eventTimeOnDay(event, dateKey)}
                    {showsRange && event.endsAt && (
                      <span className="block text-[13px] leading-[18px] wght-450">
                        {kstTimeLabel(event.endsAt)}
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[17px] leading-[21px] wght-620 tracking-[-0.03em]">
                      {tag && <>{tag.label} </>}
                      {event.title}
                    </span>
                    {detail.length > 0 && (
                      <span className="mt-0.5 block break-words text-[13px] leading-[18px]">
                        {detail.join(", ")}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Desktop month side column: the chosen (or today's) day, then the nearest exams and deadlines. */
function MonthAside({
  dateKey,
  events,
  upcoming,
  onSelectEvent,
  onJump,
  onShowAll,
}: {
  dateKey: string;
  events: EventView[];
  upcoming: { event: EventView; daysLeft: number }[];
  onSelectEvent: (event: EventView, anchor: DOMRect) => void;
  onJump: (dateKey: string) => void;
  onShowAll: () => void;
}) {
  const [, month, day] = dateKey.split("-").map(Number);
  const sorted = [...events].sort(
    (a, b) => Number(b.allDay) - Number(a.allDay) || a.startsAt.localeCompare(b.startsAt),
  );
  return (
    <aside
      aria-label="고른 날과 다가오는 마감"
      className="mt-[18px] hidden items-start gap-[18px] lg:grid lg:grid-cols-2"
    >
      <section className="glass-card rounded-[28px] px-5 pb-3 pt-5">
        <h2 className="border-b border-[var(--color-line)] pb-3 text-[18px] wght-600 tracking-[-0.015em] text-[var(--color-apple-ink)]">
          {month}월 {day}일 {WEEKDAYS[weekdayOfDateKey(dateKey)]}요일
        </h2>
        {sorted.length === 0 ? (
          <p className="py-4 text-[14px] text-[var(--color-apple-muted)]">이날은 일정이 없어요.</p>
        ) : (
          <ul>
            {sorted.map((event) => (
              <li key={event.id}>
                <button
                  type="button"
                  onClick={(pointer) =>
                    onSelectEvent(event, pointer.currentTarget.getBoundingClientRect())
                  }
                  className="flex min-h-12 w-full items-baseline gap-4 rounded-md py-2.5 text-left transition-colors hover:bg-[var(--color-surface-cream)]"
                >
                  <span
                    className={`w-12 shrink-0 text-[14px] tabular-nums ${
                      isStudyEvent(event)
                        ? "wght-500 text-[var(--color-urgent-strong)]"
                        : "text-[var(--color-apple-muted)]"
                    }`}
                  >
                    {event.allDay ? "종일" : eventTimeOnDay(event, dateKey)}
                  </span>
                  <span className="min-w-0 break-words text-[15px] text-[var(--color-apple-ink)]">
                    {event.title}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="glass-card rounded-[28px] px-5 pb-3 pt-5">
        <div className="flex items-baseline justify-between border-b border-[var(--color-line)] pb-3">
          <h2 className="text-[18px] wght-600 tracking-[-0.015em] text-[var(--color-apple-ink)]">
            다가오는 시험과 마감
          </h2>
          <button
            type="button"
            onClick={onShowAll}
            aria-label="시험과 마감 모아보기"
            className="text-[13px] wght-450 text-sub hover:underline"
          >
            모아보기
          </button>
        </div>
        {upcoming.length === 0 ? (
          <p className="py-4 text-[14px] text-[var(--color-apple-muted)]">
            30일 안에 시험이나 마감이 없어요.
          </p>
        ) : (
          <ul>
            {upcoming.map(({ event, daysLeft }) => {
              const target = kstDateKey(studyTargetTime(event));
              return (
                <li key={event.id} className="border-b border-[var(--color-line)] last:border-b-0">
                  <button
                    type="button"
                    onClick={() => onJump(target)}
                    className="flex min-h-14 w-full items-baseline gap-4 rounded-md py-3 text-left transition-colors hover:bg-[var(--color-surface-cream)]"
                  >
                    <span
                      className={`w-12 shrink-0 text-[15px] wght-600 tabular-nums ${
                        daysLeft <= 3
                          ? "text-[var(--color-urgent-strong)]"
                          : "text-[var(--color-apple-ink)]"
                      }`}
                    >
                      {daysLeft === 0 ? "오늘" : `D-${daysLeft}`}
                    </span>
                    <span className="min-w-0">
                      <span className="block break-words text-[15px] text-[var(--color-apple-ink)]">
                        {event.title}
                      </span>
                      <span className="mt-0.5 block text-[13px] text-[var(--color-apple-muted)]">
                        {event.kind === "exam"
                          ? "시험"
                          : event.kind === "assignment"
                            ? "과제"
                            : "발표"}
                        {event.courseName ? `, ${event.courseName}` : ""}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </aside>
  );
}

function ScaleToggle({
  scale,
  onChange,
}: {
  scale: CalendarScale;
  onChange: (s: CalendarScale) => void;
}) {
  const opts: Array<{ value: CalendarScale; label: string }> = [
    { value: "day", label: "일" },
    { value: "week", label: "주" },
    { value: "month", label: "월" },
    { value: "year", label: "년" },
    { value: "agenda", label: "목록" },
  ];
  return (
    <div
      role="tablist"
      aria-label="보기 스케일"
      className="flex min-w-0 flex-1 items-center gap-0.5 rounded-full bg-group p-0.5 sm:inline-flex sm:flex-none sm:shrink-0"
    >
      {opts.map((o) => {
        const active = scale === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(event) => {
              // Phones hide the year tab, so arrow keys walk only the tabs on screen.
              const tabs = [
                ...(event.currentTarget
                  .closest('[role="tablist"]')
                  ?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? []),
              ].filter((tab) => tab.offsetParent !== null);
              const index = tabs.indexOf(event.currentTarget);
              const count = tabs.length;
              const next =
                event.key === "ArrowRight"
                  ? (index + 1) % count
                  : event.key === "ArrowLeft"
                    ? (index + count - 1) % count
                    : event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? count - 1
                        : null;
              if (next === null) return;
              event.preventDefault();
              tabs[next]?.focus();
              tabs[next]?.click();
            }}
            className={`inline-flex h-11 min-w-11 flex-1 items-center justify-center rounded-full px-2 text-[13px] transition-colors sm:flex-none sm:text-[12px] ${
              o.value === "year" ? "max-sm:hidden" : ""
            } ${
              active
                ? "wght-620 bg-tile text-[var(--color-apple-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                : "wght-450 text-[var(--color-apple-muted)] hover:text-[var(--color-apple-ink)]"
            }`}
            style={{ letterSpacing: "-0.012em" }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function LayerFilters({
  selected,
  all,
  onChange,
}: {
  selected: CalendarLayer[];
  all: boolean;
  onChange: (next: CalendarLayer[] | null) => void;
}) {
  const controlClass =
    "min-h-11 rounded-full px-2.5 text-xs font-semibold text-fg-muted transition-colors hover:text-fg aria-pressed:bg-tile aria-pressed:text-fg aria-pressed:shadow-[0_1px_2px_rgba(0,0,0,0.08)] sm:px-3";
  return (
    <fieldset
      aria-label="표시할 일정"
      className="flex min-w-0 shrink-0 gap-0.5 rounded-full border-0 bg-group p-0.5 sm:flex-wrap"
    >
      <button
        type="button"
        aria-pressed={all}
        onClick={() => onChange(null)}
        className={controlClass}
      >
        모두
      </button>
      {CALENDAR_LAYERS.map(({ id, label }) => {
        const active = !all && selected.includes(id);
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            className={controlClass}
            onClick={() =>
              onChange(
                all ? [id] : active ? selected.filter((layer) => layer !== id) : [...selected, id],
              )
            }
          >
            {label}
          </button>
        );
      })}
    </fieldset>
  );
}

function NavButton({
  children,
  onClick,
  ...rest
}: {
  children: React.ReactNode;
  onClick: () => void;
  "aria-label"?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      {...rest}
      className="inline-flex h-11 w-8 items-center justify-center rounded-lg text-[16px] min-[380px]:w-11 text-[var(--color-apple-muted)] hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)] sm:text-[15px]"
    >
      {children}
    </button>
  );
}

function DayCell({
  cell,
  events,
  spanRows,
  shownSpans,
  isSelected,
  interactiveEvents,
  rows,
  selectedEventId,
  isInDragRange,
  onSelectDay,
  onSelectEvent,
  onContextDay,
  onContextEvent,
  onDragStart,
  onDragOver,
  onDragEnd,
}: {
  cell: MonthCell;
  events: EventView[];
  spanRows: number;
  shownSpans: Set<string>;
  isSelected?: boolean;
  /** 모바일은 날짜 전체를 눌러 큰 목록에서 선택하고, 데스크톱만 작은 칩을 직접 누른다. */
  interactiveEvents: boolean;
  /** Titled rows per day, spans included. The rest folds into "+N". */
  rows: number;
  /** 클릭된 이벤트 id — 칩이 진해지는 selected 표시 */
  selectedEventId?: string | null;
  /** 드래그로 선택된 범위 안에 들어가있나 — 셀 배경 강조 */
  isInDragRange?: boolean;
  /** 셀 빈 영역 클릭 — 그 날 일정 모음 패널 열기. anchorRect는 데스크톱 popover 자리잡기용. */
  onSelectDay?: (anchorRect: DOMRect) => void;
  /** 칩 클릭 — anchorRect는 popover가 옆에 자리 잡는 좌표 */
  onSelectEvent?: (e: EventView, anchorRect: DOMRect) => void;
  /** 셀 빈 영역 우클릭 — "이 날에 일정 추가" 메뉴 */
  onContextDay?: (pos: { x: number; y: number }) => void;
  /** 일정 칩 우클릭 — 이벤트별 메뉴 */
  onContextEvent?: (e: EventView, pos: { x: number; y: number }) => void;
  /** 드래그 시작 (mousedown on empty cell area) */
  onDragStart?: () => void;
  /** 드래그 진행 중 다른 셀로 진입 */
  onDragOver?: () => void;
  /** 드래그 종료 */
  onDragEnd?: () => void;
}) {
  const maxChips = Math.max(1, rows - spanRows);
  const singleDay = events
    .filter((event) => {
      const { start, end } = eventDateRange(event);
      return !event.allDay && start === end;
    })
    .slice(0, maxChips);
  const hiddenCount = events.length - singleDay.length - shownSpans.size;

  function handleDayClick(e: React.MouseEvent<HTMLButtonElement>) {
    // 데스크톱 popover가 이 셀 옆에 자리 잡도록 셀 자체의 DOMRect를 전달.
    // (anchorRect 없이 호출하면 popover가 화면 밖으로 밀려 빈 셀 클릭 시 안 뜸.)
    const rect =
      e.currentTarget.parentElement?.getBoundingClientRect() ??
      e.currentTarget.getBoundingClientRect();
    onSelectDay?.(rect);
  }

  function handleDayContext(e: React.MouseEvent) {
    // 칩에서 발생한 우클릭은 ChipButton이 stopPropagation으로 막음. 빈 영역만 통과.
    e.preventDefault();
    e.stopPropagation();
    onContextDay?.({ x: e.clientX, y: e.clientY });
  }

  function handleMouseDown(e: React.MouseEvent<HTMLButtonElement>) {
    if (e.button !== 0) return;
    onDragStart?.();
  }
  function handleMouseEnter() {
    onDragOver?.();
  }
  function handleMouseUp() {
    onDragEnd?.();
  }

  return (
    <div
      className={`relative flex min-h-[60px] min-w-0 flex-col px-[1.5px] pb-1.5 sm:min-h-[96px] sm:px-1 lg:min-h-[clamp(96px,calc((100dvh-226px)/var(--weeks)),150px)] ${
        isInDragRange ? "ring-2 ring-inset ring-fg" : ""
      }`}
    >
      <button
        type="button"
        data-day-bg
        aria-label={`${cell.date.getUTCMonth() + 1}월 ${cell.date.getUTCDate()}일, 일정 ${events.length}개${events.length > 0 ? `: ${events.slice(0, 3).map(formatEventCompact).join(", ")}` : ""}`}
        onClick={handleDayClick}
        onContextMenu={handleDayContext}
        onMouseDown={handleMouseDown}
        onMouseEnter={handleMouseEnter}
        onMouseUp={handleMouseUp}
        className="absolute inset-x-px inset-y-0.5 z-0 cursor-pointer rounded-[14px] outline-none transition-colors hover:bg-[var(--color-surface-cream)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-apple-action)]"
        style={isInDragRange || isSelected ? { backgroundColor: "var(--color-group)" } : undefined}
      />
      <div className="pointer-events-none relative z-[1] flex h-7 items-center justify-center sm:h-9">
        <span
          className={`inline-grid h-[26px] min-w-[26px] place-items-center rounded-full px-1 text-[14px] wght-500 tabular-nums sm:text-[15px] ${
            cell.isToday
              ? "bg-action wght-620 text-on-action"
              : !cell.inMonth
                ? "text-fg-muted"
                : cell.date.getUTCDay() === 0
                  ? "text-[var(--color-urgent-strong)]"
                  : "text-fg"
          }`}
        >
          {cell.date.getUTCDate()}
        </span>
      </div>
      <ul
        className="pointer-events-none relative z-[1] flex min-w-0 flex-col gap-[2px]"
        style={{ marginTop: spanRows * (interactiveEvents ? 24 : 16) }}
      >
        {singleDay.map((e) => (
          <li key={e.id} className={interactiveEvents ? "pointer-events-auto" : undefined}>
            <EventChip
              event={e}
              selected={selectedEventId === e.id}
              label={formatEventCompact(e)}
              title={formatEventHeading(e)}
              interactive={interactiveEvents}
              onClick={(rect) => onSelectEvent?.(e, rect)}
              onContext={e.academicSource ? undefined : (pos) => onContextEvent?.(e, pos)}
            />
          </li>
        ))}
        {hiddenCount > 0 && (
          <li className="pointer-events-auto">
            <button
              type="button"
              aria-label={`${cell.date.getUTCMonth() + 1}월 ${cell.date.getUTCDate()}일 일정 ${hiddenCount}개 더 보기`}
              onClick={handleDayClick}
              className="block w-full truncate rounded-[4px] px-1 py-0.5 text-left text-[10px] wght-600 text-[var(--color-apple-muted)] hover:bg-[var(--color-apple-pearl)] focus-visible:outline-2 sm:text-xs sm:text-[var(--color-apple-action)]"
            >
              +{hiddenCount}
              <span className="hidden sm:inline">개</span>
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

const STUDY_TAG: Partial<Record<EventView["kind"], { label: string; className: string }>> = {
  exam: { label: "시험", className: "text-urgent" },
  assignment: { label: "과제", className: "text-[var(--color-apple-action)]" },
  presentation: { label: "발표", className: "text-[var(--color-apple-action)]" },
};

function EventChip({
  event,
  selected,
  label,
  title,
  interactive,
  onClick,
  onContext,
}: {
  event: EventView;
  selected?: boolean;
  label: string;
  title?: string;
  interactive: boolean;
  /** anchorRect: 칩 자체의 DOMRect — popover가 옆에 자리 잡을 좌표 */
  onClick: (anchorRect: DOMRect) => void;
  onContext?: (pos: { x: number; y: number }) => void;
}) {
  const isDark = useIsDark();
  const opacity = selected ? 29 : 18;
  const backgroundColor = calendarEventBackground(event, isDark, opacity);
  const ink = calendarEventInk(event, isDark);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Exams and deadlines carry a short kind tag and heavier text so they stand out from classes.
  const studyTag = isStudyEvent(event) ? STUDY_TAG[event.kind] : null;
  const weight = selected || studyTag ? "wght-600" : "wght-450";
  const tag = studyTag ? <span className="mr-1 wght-700">{studyTag.label}</span> : null;
  const btnRef = useRef<HTMLButtonElement>(null);

  function handleContext(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    onContext?.({ x: e.clientX, y: e.clientY });
  }
  function handleClick(e: React.MouseEvent) {
    e.stopPropagation();
    const rect = btnRef.current?.getBoundingClientRect() ?? new DOMRect(e.clientX, e.clientY, 0, 0);
    onClick(rect);
  }
  function handleTouchStart(e: React.TouchEvent) {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    const t = e.touches[0];
    if (!t) return;
    const x = t.clientX;
    const y = t.clientY;
    longPressTimer.current = setTimeout(() => {
      try {
        navigator.vibrate?.(8);
      } catch {
        /* noop */
      }
      onContext?.({ x, y });
      longPressTimer.current = null;
    }, 500);
  }
  function handleTouchEnd() {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  }

  if (!interactive) {
    // Phone month: a short tinted title, readable without a tap. The day button carries the
    // full names for screen readers, so this stays hidden from them.
    const phoneBackground = calendarEventBackground(event, isDark, selected ? 29 : 18);
    return (
      <span
        aria-hidden
        title={title}
        // Whole words only, never an ellipsis: the list under the grid carries the full title.
        // A word wider than the cell has to break; splitBalancedWords offers a break in its
        // middle ("데이터/베이스") instead of leaving a lone syllable ("데이터베이/스").
        className={`block break-keep rounded-[6px] px-[4px] py-px text-[10px] leading-[13px] [overflow-wrap:anywhere] ${
          studyTag ? "wght-600" : "wght-500"
        }`}
        style={{
          backgroundColor: phoneBackground,
          color: calendarEventInk(event, isDark),
          letterSpacing: "-0.04em",
        }}
      >
        {splitBalancedWords(leadingWords(event.title, 4))}
      </span>
    );
  }

  // 시간 지정 — 글자만(좌측 색 세로 bar 제거. 사용자 요청: 세로선 빼고 글자 최대한).
  return (
    <button
      ref={btnRef}
      type="button"
      onClick={handleClick}
      onContextMenu={handleContext}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onTouchMove={handleTouchEnd}
      title={title}
      className={`group relative block w-full rounded-[7px] px-1.5 py-[2px] text-left text-[11px] leading-[1.35] transition-[filter] duration-150 hover:brightness-95 sm:rounded-[8px] sm:text-[12px] sm:leading-[1.4] ${
        weight
      }`}
      style={{
        backgroundColor,
        color: ink,
        letterSpacing: "-0.03em",
      }}
    >
      {/* Titles wrap and end on a whole word, never an ellipsis: users asked to read them.
          Laptops: the start time leads, Google Calendar style; tablets keep the width for the title. */}
      <span className="block break-keep [overflow-wrap:anywhere]">
        <span className="mr-1 hidden tabular-nums wght-400 opacity-70 lg:inline">
          {kstTimeLabel(event.startsAt)}
        </span>
        {tag}
        {leadingWords(label, 8)}
      </span>
    </button>
  );
}

/**
 * Calendar inspector overlay — 데스크톱·모바일 분기.
 *
 * 데스크톱(md+): 우측에서 슬라이드 인하는 sticky 패널. 백드롭은 살짝만 dim (Apple 캘린더 톤).
 * 모바일(<md): 화면 하단에서 올라오는 bottom sheet. 헤더 grabber bar로 swipe down 가능.
 *
 * DESIGN.md §10 가드:
 *  - generic shadcn 모달(흰 카드 + 헤더 + X) 형식 사용 X — 내용 자체가 EventDetailPanel
 *  - 백드롭 blur 없음 (살짝 ink 30% dim만)
 *  - 데스크톱은 가운데 모달 X — Apple 캘린더처럼 우측 inspector
 */
function CalendarInspector({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const dragStartY = useRef<number | null>(null);
  const [dragOffset, setDragOffset] = useState(0);
  // Portal mount는 hydration 안전을 위해 클라이언트에서만.
  // 이유: 캘린더 board가 `fade-up` 애니메이션 끝에 transform: matrix(...) identity를 남겨
  // position: fixed의 containing block을 viewport에서 board로 바꿔버림 → 모바일 sheet가
  // 화면 아래로 밀려나는 버그가 있었음. createPortal로 body 직속 mount해 회피.
  const [portalReady, setPortalReady] = useState(false);
  useEffect(() => {
    setPortalReady(true);
  }, []);
  useDialogFocus(sheetRef, open && portalReady);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (sheetRef.current && !isTopPanel(sheetRef.current)) return;
      onClose();
    }
    window.addEventListener("keydown", onKey);
    // 데스크톱은 사이드 패널이라 body 스크롤 잠금. 모바일은 시트가 화면 절반만
    // 차지하므로 캘린더 영역이 살아있어야 하고, 거기서 스크롤하면 시트가 닫혀야 함.
    const isMobile = window.matchMedia("(max-width: 767px)").matches;
    const prevOverflow = document.body.style.overflow;
    if (!isMobile) {
      document.body.style.overflow = "hidden";
    }
    // 모바일: 시트 밖(=캘린더 영역)에서 일어나는 touchmove를 닫힘 신호로 사용.
    // 시트 내부 스크롤은 sheetRef로 contains 검사해서 제외.
    function onOutsideTouchMove(e: TouchEvent) {
      if (!isMobile) return;
      const target = e.target as Node | null;
      if (target && sheetRef.current?.contains(target)) return;
      onClose();
    }
    window.addEventListener("touchmove", onOutsideTouchMove, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("touchmove", onOutsideTouchMove);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  function handleTouchStart(e: React.TouchEvent) {
    dragStartY.current = e.touches[0]?.clientY ?? null;
  }
  function handleTouchMove(e: React.TouchEvent) {
    if (dragStartY.current == null) return;
    const y = e.touches[0]?.clientY ?? dragStartY.current;
    const delta = Math.max(0, y - dragStartY.current); // 위로는 안 끌림
    setDragOffset(delta);
  }
  function handleTouchEnd() {
    if (dragOffset > 120) {
      // 충분히 내려갔으면 닫음
      setDragOffset(0);
      dragStartY.current = null;
      onClose();
      return;
    }
    // 다시 원위치
    setDragOffset(0);
    dragStartY.current = null;
  }

  if (!open || !portalReady) return null;

  const overlay = (
    // pointer-events-none + 자식만 pointer-events-auto — 모바일에서 캘린더 영역
    // 클릭이 wrapper에 막히지 않게. backdrop·sheet 자식에는 별도 pointer-events-auto.
    <div className="pointer-events-none fixed inset-0 z-40" aria-hidden={!open}>
      {/* Backdrop — 데스크톱만. 모바일은 캘린더가 살아 있어야 하므로 backdrop X
          (캘린더 영역 터치는 그대로 통과, 시트 닫힘은 touchmove 또는 시트 외부 탭으로). */}
      <button
        type="button"
        aria-label="닫기"
        onClick={onClose}
        className="pointer-events-auto absolute inset-0 hidden bg-black/15 transition-opacity duration-200 md:block"
      />

      {/* 데스크톱: 우측 float panel — Apple Inspector 톤. 그릇 그림자 최소화. */}
      <div className="pointer-events-none absolute inset-y-6 right-6 hidden w-[380px] md:block lg:w-[400px]">
        <div
          className="pointer-events-auto h-full overflow-y-auto rounded-[16px] bg-group"
          style={{ animation: "calInspectorSlideInRight 220ms ease-out" }}
        >
          {children}
        </div>
      </div>

      {/* 모바일: bottom sheet — 화면 절반 정도 차지. 캘린더 위쪽이 살아있어 그대로 보임. */}
      <div
        ref={sheetRef}
        role="dialog"
        aria-label="일정"
        tabIndex={-1}
        className="pointer-events-auto absolute inset-x-0 bottom-0 outline-none md:hidden"
        style={{
          transform: `translateY(${dragOffset}px)`,
          transition: dragOffset === 0 ? "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)" : "none",
          animation:
            dragOffset === 0
              ? "calInspectorSlideInUp 240ms cubic-bezier(0.22, 1, 0.36, 1)"
              : undefined,
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div className="max-h-[60vh] overflow-y-auto rounded-t-[24px] border-t border-[var(--color-apple-hairline)] bg-bg">
          {/* Grabber bar — swipe down affordance. 동그라미 점(●) 아니라 가로 bar이므로
              DESIGN.md §10 가드와 충돌 X (점 금지는 좌측 카테고리 점 패턴 한정). */}
          <div className="flex justify-center pt-2.5 pb-1">
            <span
              aria-hidden
              className="block h-1 w-9 rounded-[16px] bg-[var(--color-apple-hairline)]"
            />
          </div>
          {children}
        </div>
      </div>

      <style jsx>{`
        @keyframes calInspectorSlideInRight {
          from {
            opacity: 0;
            transform: translateX(8px);
          }
          to {
            opacity: 1;
            transform: translateX(0);
          }
        }
        @keyframes calInspectorSlideInUp {
          from {
            transform: translateY(100%);
          }
          to {
            transform: translateY(0);
          }
        }
      `}</style>
    </div>
  );

  // body 직속에 portal — board 그리드의 fade-up transform이 fixed containing block을
  // 캐치하는 문제를 회피. (Popover와 동일한 패턴.)
  return createPortal(overlay, document.body);
}

// ChipButton·UpcomingRow — 사이드바 제거(2026-05-23)로 함께 삭제됨.

/**
 * 일정 상세 인스펙터 — Apple Calendar Inspector 톤을 학생 컨텍스트로 재해석.
 *
 * 사용자 강요 (2026-05-23): "디자인 완전 혁신적으로 바꿔. 닷 쓰지 마. 모달 그릇 X."
 *
 * 재구성된 디자인 결정:
 *  - kindLabel 뱃지 X — kind는 헤드라인 컬러로만 표현 (정보가 곧 디자인)
 *  - 좌측 3px 컬러 바 X — 사용자가 "얇은 좌측 바도 의심스러움"이라며 제거 요청
 *  - 동그라미 점(`●`) 어디에도 X
 *  - 카드 그릇·헤더·구분선 최소화. 공백으로 그루핑
 *  - 정보 위계 (위에서 아래로):
 *      1) 한 줄 헤드라인: "D-3 · 글로컬 영어 I" (kind 색)
 *      2) display 제목 (22px)
 *      3) 큰 타이포 시간 (Apple Mail/Calendar Inspector 톤)
 *      4) 비중 한 줄
 *      5) 메모 (구분선 없이 공백으로)
 *  - 액션은 우상단 작은 아이콘 (연필·휴지통). 닫기 버튼 X — popover/sheet 자체가 외부 클릭으로 닫힘
 */
function EventDetailPanel({
  event,
  initialEditing = false,
  kindLabel,
  onClose,
  onRequestDelete,
  onPatched,
  quickActions,
}: {
  event: EventView;
  initialEditing?: boolean;
  quickActions?: ContextMenuItem[];
  kindLabel: Record<EventView["kind"], string>;
  onClose: () => void;
  onRequestDelete: () => void;
  onPatched: (patch: Partial<EventView>) => void;
}) {
  void kindLabel; // kindLabel은 더 이상 본문에 표시 안 함. 정보 위계로 충분.
  void onClose; // popover/sheet가 외부 클릭으로 닫혀서 명시 X 버튼 불필요

  const mounted = useMounted();
  const [editing, setEditing] = useState(initialEditing);

  if (event.academicSource) {
    const start = kstParts(event.startsAt);
    const end = kstParts(event.endsAt ?? event.startsAt);
    const date = `${start.month}월 ${start.day}일`;
    return (
      <article className="grid gap-3 p-6">
        <p className="text-xs font-semibold text-fg-muted">
          학사 일정, {event.academicSource.school}
        </p>
        <h3 className="break-words text-[22px] font-bold leading-tight text-fg">{event.title}</h3>
        <p className="text-sm text-fg-muted">
          {date}
          {start.month !== end.month || start.day !== end.day
            ? ` – ${end.month}월 ${end.day}일`
            : ""}
        </p>
        {event.academicSource.url && (
          <a
            href={event.academicSource.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--color-accent)] hover:underline"
          >
            학교 공식 일정 보기
          </a>
        )}
      </article>
    );
  }

  const isRecurringClass = event.kind === "class" && !!event.courseId;

  if (editing) {
    return (
      <EventEditForm
        event={event}
        isRecurringClass={isRecurringClass}
        onCourseColorSaved={(courseColor) => onPatched({ courseColor })}
        onCancel={() => setEditing(false)}
        onSaved={(patch) => {
          setEditing(false);
          onPatched(patch);
        }}
      />
    );
  }

  const date = kstParts(event.startsAt);
  const days =
    dateKeyToDayNumber(kstDateKey(event.startsAt)) - dateKeyToDayNumber(kstDateKey(new Date()));
  const dDayLabel = !mounted ? "" : days === 0 ? "오늘" : days < 0 ? `D+${-days}` : `D-${days}`;
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][date.weekday];

  // 시간 — Apple Inspector는 시간을 큰 타이포로 강조. 종일·구간 일정도 같은 자리.
  const timeStart = event.allDay ? "종일" : kstTimeLabel(event.startsAt);
  const endDate = event.endsAt ? event.endsAt : null;
  const timeEnd = endDate && !event.allDay ? kstTimeLabel(endDate) : null;
  const { start, end } = eventDateRange(event);
  const endParts = kstParts(event.endsAt ?? event.startsAt);
  const crossesDate =
    start !== end || (!event.allDay && kstDateKey(event.endsAt ?? event.startsAt) !== start);
  const dateLine = crossesDate
    ? `${date.month}월 ${date.day}일 – ${endParts.month}월 ${endParts.day}일`
    : `${date.month}월 ${date.day}일 ${weekday}요일`;

  // 헤드라인 1줄 — 사용자 요청 예시 "D-3 · 글로컬 영어 I". 학생에게 1급 정보.
  // course 없으면 D-day만, course 있으면 D-day · course.
  const headlineParts: string[] = [];
  if (dDayLabel) headlineParts.push(dDayLabel);
  if (event.courseName) headlineParts.push(event.courseName);
  const headline = headlineParts.join(", ");
  const action = studyAction(event);

  return (
    <article className="relative">
      {/* 우상단 액션 — float. 본문 padding 위에 absolute로 띄움 (Apple Mail Inspector 톤). */}
      <div className="absolute right-3 top-3 z-10 flex items-center gap-0.5">
        <InspectorIconButton ariaLabel="수정" onClick={() => setEditing(true)}>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
            <title>수정</title>
            <path
              d="M9.5 2.5l2 2-7 7H2.5v-2l7-7z"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </InspectorIconButton>
        <InspectorIconButton ariaLabel="삭제" destructive onClick={onRequestDelete}>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
            <title>삭제</title>
            <path
              d="M3 4h8M5.5 4V2.5h3V4M4 4l.5 8h5L10 4M6 6.5v3.5M8 6.5v3.5"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </InspectorIconButton>
      </div>

      <div className="flex flex-col px-6 pb-6 pt-6">
        {/* One line: D-day and course. The event colour is too light for text this small. */}
        {headline && (
          <p
            className="pr-24 text-[14px] wght-620 tabular-nums text-sub"
            style={{ letterSpacing: "-0.006em" }}
          >
            {headline}
          </p>
        )}

        {/* Display 제목 — 위계 가장 강함. Pretendard 가변 폰트 wght-620 + tight letter-spacing. */}
        <h3
          className="mt-2 text-[22px] leading-[1.2] wght-600 text-[var(--color-apple-ink)] pr-16"
          style={{ letterSpacing: "-0.018em" }}
        >
          {event.title || formatEventHeading(event)}
        </h3>

        {/* 시간 — Apple Inspector 톤. 큰 타이포로 본 정보임을 표현. tabular-nums로 정렬. */}
        <div className="mt-5">
          <p
            className="text-[15px] wght-450 text-[var(--color-apple-muted)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            {dateLine}
          </p>
          <p
            className="mt-0.5 text-[28px] leading-[1.05] wght-560 tabular-nums text-[var(--color-apple-ink)]"
            style={{ letterSpacing: "-0.022em" }}
          >
            {timeEnd ? (
              <>
                {timeStart}
                <span className="mx-1.5 text-[var(--color-apple-muted)] wght-450">–</span>
                {timeEnd}
              </>
            ) : (
              timeStart
            )}
          </p>
        </div>

        {quickActions && quickActions.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {quickActions.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className="min-h-11 rounded-[16px] bg-group px-3 text-[15px] wght-560 text-[var(--color-apple-ink)]"
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        {/* 비중·코스 링크 — 라벨 없이. 코스명은 헤드라인에 이미 나왔으니 비중만 (course 링크는 inline action). */}
        {(event.weightPercent != null || event.courseName) && (
          <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            {event.weightPercent != null && (
              <span
                className="text-[15px] wght-560 tabular-nums text-[var(--color-apple-ink)]"
                style={{ letterSpacing: "-0.012em" }}
              >
                비중 {event.weightPercent}%
              </span>
            )}
            {event.courseName && action?.label !== "과목 자료" && (
              <Link
                href={`/dashboard/study/${event.courseId ?? encodeURIComponent(event.courseName)}`}
                className="inline-flex min-h-11 items-center gap-0.5 text-[15px] wght-560 text-[var(--color-accent)]"
              >
                {event.courseName} 자료 <ChevronRight size={15} aria-hidden />
              </Link>
            )}
          </div>
        )}

        {event.reminderMinutes != null && (
          <p className="mt-4 text-[14px] text-[var(--color-apple-muted)]">
            알림 {event.reminderMinutes === 0 ? "시작 시각" : `${event.reminderMinutes}분 전`}
          </p>
        )}

        {action && (
          <Link
            href={action.href}
            className="mt-3 inline-flex min-h-11 items-center gap-0.5 self-start text-[15px] wght-560 text-[var(--color-accent)]"
          >
            {action.label} <ChevronRight size={15} aria-hidden />
          </Link>
        )}

        {/* Class slots: recording is one tap from the event, so it's found during the lecture. */}
        {event.kind === "class" && event.courseId && (
          <Link
            href={`/dashboard/study/${encodeURIComponent(event.courseId)}/lectures`}
            className="mt-4 inline-flex min-h-11 items-center gap-1.5 self-start rounded-full bg-action px-4 text-sm wght-500 text-on-action transition-opacity hover:opacity-90"
          >
            <Mic size={15} aria-hidden /> 이 수업 녹음 올리기
          </Link>
        )}

        {/* 위치 — 실제 저장·조회가 끝까지 연결된 정보만 노출한다. */}
        {event.location && (
          <ul className="mt-4 flex flex-col gap-1.5">
            <li
              className="text-[14px] wght-450 text-[var(--color-apple-ink)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              <span className="text-[var(--color-apple-muted)]">위치 </span>
              {event.location}
            </li>
          </ul>
        )}

        {/* 메모 — 라벨·구분선 없이 공백으로 분리. Apple Notes 톤. */}
        {event.notes && (
          <p
            className="mt-6 whitespace-pre-wrap text-[15px] leading-[1.6] wght-450 text-[var(--color-apple-ink)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            {event.notes}
          </p>
        )}

        {(event.sourceMaterialId || event.sourceMaterialTitle || event.confidence != null) && (
          <div className="mt-6 rounded-[16px] bg-group px-4 py-4">
            <p
              className="text-[13px] wght-600 text-[var(--color-apple-muted)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              자료 근거
            </p>
            <dl className="mt-3 grid gap-2">
              <EvidenceLine
                label="출처"
                value={
                  event.sourceMaterialTitle ??
                  (event.sourceMaterialId
                    ? "자료에서 찾은 일정"
                    : event.confirmed
                      ? "직접 확인한 일정"
                      : "직접 입력한 일정")
                }
              />
              {event.notes && <EvidenceLine label="메모" value={event.notes} />}
              <EvidenceLine
                label="상태"
                value={
                  event.confirmed
                    ? "확인됨"
                    : event.confidence != null && event.confidence < 0.85
                      ? "확인 필요"
                      : "검토 전"
                }
                tone={
                  !event.confirmed ? "var(--color-tint-assign-ink)" : "var(--color-tint-class-ink)"
                }
              />
              {event.confidence != null && (
                <EvidenceLine label="확신도" value={`${Math.round(event.confidence * 100)}%`} />
              )}
            </dl>
          </div>
        )}
      </div>
    </article>
  );
}

function CalendarDeleteDialog({
  event,
  scope,
  onScopeChange,
  onClose,
  onConfirm,
}: {
  event: EventView;
  scope: EventChangeScope;
  onScopeChange: (scope: EventChangeScope) => void;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const classSeries = event.kind === "class" && Boolean(event.courseId);
  const recurring = classSeries || Boolean(event.repeatGroupId);
  const affected =
    scope === "following"
      ? "이 일정부터"
      : scope === "all"
        ? classSeries
          ? "학기 전체"
          : "모든 반복 일정"
        : "이 일정만";
  return (
    <ConfirmDialog
      open
      title={classSeries ? "수업 일정 삭제" : recurring ? "반복 일정 삭제" : "일정 삭제"}
      description={`"${formatEventHeading(event)}"\n\n${recurring ? "어떤 일정을 삭제할까요?" : "이 일정을 지울까요? 되돌릴 수 없어요."}`}
      confirmLabel={recurring ? `${affected} 삭제` : "삭제"}
      destructive
      onConfirm={onConfirm}
      onClose={onClose}
    >
      {recurring && (
        <RepeatScope
          action="삭제"
          classSeries={classSeries}
          value={scope}
          onChange={onScopeChange}
        />
      )}
    </ConfirmDialog>
  );
}

function EvidenceLine({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="grid grid-cols-[48px_1fr] gap-3">
      <dt
        className="text-[13px] wght-560 text-[var(--color-apple-muted)]"
        style={{ letterSpacing: "-0.012em" }}
      >
        {label}
      </dt>
      <dd
        className="min-w-0 text-[14px] leading-[1.45] wght-560 text-[var(--color-apple-ink)]"
        style={{ letterSpacing: "-0.012em", color: tone }}
      >
        {value}
      </dd>
    </div>
  );
}

/**
 * macOS Mail/Calendar inspector 우상단의 작은 아이콘 버튼.
 * 작고 조용. hover에서만 살짝 옅은 회색 배경. destructive면 hover시 코랄 톤.
 */
function InspectorIconButton({
  children,
  ariaLabel,
  onClick,
  destructive = false,
}: {
  children: React.ReactNode;
  ariaLabel: string;
  onClick: () => void;
  destructive?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={
        destructive
          ? "inline-flex h-11 w-11 items-center justify-center rounded-[16px] text-[var(--color-apple-muted)] transition-colors hover:bg-[var(--color-urgent-soft)] hover:text-[var(--color-urgent-strong)]"
          : "inline-flex h-11 w-11 items-center justify-center rounded-[16px] text-[var(--color-apple-muted)] transition-colors hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)]"
      }
    >
      {children}
    </button>
  );
}

/**
 * 특정 날짜의 모든 일정 인스펙터 — Apple Calendar 톤 재해석.
 *
 * 사용자 강요 (2026-05-23):
 *  - "닷 완전 제거" — 1.5px 동그라미 점 X
 *  - "모달 그릇 X" — elev-2 + 헤더 + X 버튼 그릇 제거
 *  - "라벨 없이 정보 위계로" — kindLabel uppercase 라벨 제거
 *
 * 재구성:
 *  - 그릇 없음 (popover/sheet가 이미 그릇 역할)
 *  - 헤드라인: D-day · 날짜 한 줄 (kind 색 없음, 날짜 자체가 위계 1)
 *  - 큰 display 날짜 ("5월 19일")
 *  - 일정 리스트: 시간 (kind 컬러 텍스트) + 제목. 닷 없음, 라벨 없음.
 *  - 액션: "+ 이 날에 추가" inline link 톤
 *  - X 버튼 X (popover/sheet 외부 클릭으로 닫힘)
 */
function DayDetailPanel({
  dateIso,
  events,
  kindLabel,
  onClose,
  onSelectEvent,
  onAddOnDay,
}: {
  dateIso: string;
  events: EventView[];
  kindLabel: Record<EventView["kind"], string>;
  onClose: () => void;
  onSelectEvent: (e: EventView) => void;
  onAddOnDay: () => void;
}) {
  void kindLabel; // 더 이상 본문에 라벨 텍스트 표시 안 함 (정보 위계로 충분)
  void onClose; // popover/sheet가 외부 클릭으로 닫힘

  const mounted = useMounted();
  const [y, m, d] = dateIso.split("-").map(Number);
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][weekdayOfDateKey(dateIso)];
  const days = dateKeyToDayNumber(dateIso) - dateKeyToDayNumber(kstDateKey(new Date()));
  const dDayLabel = !mounted ? "" : days === 0 ? "오늘" : days < 0 ? `D+${-days}` : `D-${days}`;

  // 시간순 정렬
  const sorted = [...events].sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  return (
    <article className="px-6 pb-6 pt-6">
      {/* 헤드라인 1줄 — D-day(작음) 그리고 큰 날짜 (display).
          사용자 강요: "라벨 컬럼 만들지 마". 오직 정보 위계로. */}
      {dDayLabel && (
        <p
          className="text-[14px] wght-620 tabular-nums text-[var(--color-apple-muted)]"
          style={{ letterSpacing: "-0.006em" }}
        >
          {dDayLabel}
        </p>
      )}
      <h3
        className="mt-1 text-[22px] leading-[1.15] wght-600 tabular-nums text-[var(--color-apple-ink)]"
        style={{ letterSpacing: "-0.018em" }}
      >
        {m}월 {d}일
      </h3>
      <p
        className="mt-1 text-[15px] wght-450 text-[var(--color-apple-muted)]"
        style={{ letterSpacing: "-0.012em" }}
      >
        {y}년, {weekday}요일, {sorted.length === 0 ? "일정 없음" : `${sorted.length}개 일정`}
      </p>

      {/* 일정 리스트 — 닷 없음. 시간을 kind 컬러로 표현하면 카테고리 식별과 시간 정보가 한 줄.
          공백으로 리스트 헤더와 분리 (구분선 X). */}
      {sorted.length > 0 && (
        <ul className="mt-5 flex flex-col gap-0.5">
          {sorted.map((e) => {
            const tlabel = eventTimeOnDay(e, dateIso);
            const accent = eventColor(e);
            return (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => onSelectEvent(e)}
                  className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-[7px] px-2 py-2 text-left transition-colors hover:bg-[var(--color-apple-pearl)]"
                >
                  {/* 시간 — kind 컬러로 본문 텍스트. 닷·라벨 자리를 색이 대신함. */}
                  <span
                    className="shrink-0 tabular-nums text-[14px] wght-620 w-[64px]"
                    style={{ letterSpacing: "-0.012em", color: accent }}
                  >
                    {tlabel}
                  </span>
                  <span
                    className="min-w-0 flex-1 break-keep [overflow-wrap:anywhere] text-[15px] wght-560 text-[var(--color-apple-ink)]"
                    style={{ letterSpacing: "-0.012em" }}
                  >
                    {formatEventHeading(e)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* 추가 액션 — Apple식 inline link 톤. 큰 점선 박스 그릇 X. */}
      <button
        type="button"
        onClick={onAddOnDay}
        className="mt-4 inline-flex min-h-11 items-center gap-1 pr-3 text-[15px] wght-560 text-[var(--color-apple-action)] transition-opacity hover:opacity-70"
        style={{ letterSpacing: "-0.012em" }}
      >
        <span aria-hidden className="text-[16px] leading-none">
          +
        </span>
        이 날에 일정 추가
      </button>
    </article>
  );
}

/**
 * 인라인 편집 폼 — macOS Calendar inspector 톤 그대로 유지.
 *
 * 디자인 결정:
 *  - 좌측 3px accent 컬러 바 그대로 (상세와 동일 그릇)
 *  - 큰 제목 위치에 borderless input (Fantastical 패턴 — 헤더처럼 보이게)
 *  - 날짜·시간은 한 줄에 두 input (제목 아래 같은 자리)
 *  - 메모는 라벨 없이 자동 grow textarea
 *  - 우상단 ✓ (저장) / × (취소) 아이콘 버튼 — 상세와 같은 위치라 자연스럽게 토글
 *  - "일정 수정" 같은 generic 헤더 X — 화면 자체가 폼임을 입력 필드로 표현
 */
function RepeatScope({
  action,
  classSeries,
  value,
  onChange,
}: {
  action: "수정" | "삭제";
  classSeries: boolean;
  value: EventChangeScope;
  onChange: (scope: EventChangeScope) => void;
}) {
  return (
    <label className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 text-sm text-fg">
      {classSeries ? "수업 일정" : "반복 일정"} {action}
      <span className="relative ml-auto">
        <select
          aria-label={`반복 일정 ${action}`}
          className="min-h-11 appearance-none rounded-[16px] bg-transparent pl-2 pr-6 text-right text-sm text-fg-muted outline-offset-2"
          value={value}
          onChange={(event) => onChange(event.currentTarget.value as EventChangeScope)}
        >
          <option value="this">이 일정만</option>
          {!classSeries && <option value="following">이 일정부터</option>}
          <option value="all">{classSeries ? "학기 전체" : "모든 반복 일정"}</option>
        </select>
        <ChevronDown
          size={15}
          aria-hidden
          className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 text-fg-muted"
        />
      </span>
    </label>
  );
}

type RepeatChoice = CalendarRepeatFrequency | "" | "legacy";

function RepeatField({
  frequency,
  onFrequencyChange,
  until,
  onUntilChange,
  dates,
  validate = true,
}: {
  frequency: RepeatChoice;
  onFrequencyChange: (frequency: RepeatChoice) => void;
  until: string;
  onUntilChange: (date: string) => void;
  dates: ReturnType<typeof calendarRepeatEndDates> | null;
  validate?: boolean;
}) {
  return (
    <div className="border-t border-line">
      <label className="flex min-h-11 items-center justify-between gap-3 text-sm text-fg">
        반복
        <span className="relative">
          <select
            aria-label="반복"
            value={frequency}
            onChange={(event) => onFrequencyChange(event.currentTarget.value as RepeatChoice)}
            className="min-h-11 appearance-none rounded-[16px] bg-transparent pl-2 pr-6 text-right text-sm text-fg-muted outline-offset-2"
          >
            <option value="">안 함</option>
            {frequency === "legacy" && (
              <option value="legacy" disabled>
                기존 반복
              </option>
            )}
            {Object.entries(calendarRepeatLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <ChevronDown
            size={15}
            aria-hidden
            className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 text-fg-muted"
          />
        </span>
      </label>
      {dates && (
        <label className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 border-t border-line text-sm text-fg">
          반복 종료일
          <input
            type="date"
            value={until}
            min={validate ? dates.min : undefined}
            max={validate ? dates.max : undefined}
            required={validate}
            onChange={(event) => onUntilChange(event.currentTarget.value)}
            className="min-h-11 max-w-full rounded-[16px] bg-transparent px-1 text-sm tabular-nums text-fg-muted outline-offset-2"
          />
        </label>
      )}
    </div>
  );
}

function EventEditForm({
  event,
  isRecurringClass,
  onCourseColorSaved,
  onCancel,
  onSaved,
}: {
  event: EventView;
  isRecurringClass: boolean;
  onCourseColorSaved: (color: string | null) => void;
  onCancel: () => void;
  onSaved: (patch: Partial<EventView>) => void;
}) {
  const [title, setTitle] = useState(event.title);
  const [startsAt, setStartsAt] = useState(isoToKstLocalInput(event.startsAt));
  const [endsAt, setEndsAt] = useState(event.endsAt ? isoToKstLocalInput(event.endsAt) : "");
  const [notes, setNotes] = useState(event.notes ?? "");
  const [reminderMinutes, setReminderMinutes] = useState<number | null>(event.reminderMinutes);
  const [allDay, setAllDay] = useState(event.allDay);
  const [location, setLocation] = useState(event.location ?? "");
  const courseColorId = isRecurringClass && event.courseName ? event.courseId : null;
  const originalColor = courseColorId
    ? event.courseColor === "#0071e3"
      ? null
      : event.courseColor
    : event.color;
  const [color, setColor] = useState(originalColor ?? "");
  const [scope, setScope] = useState<EventChangeScope>("this");
  const initialFrequency = event.repeatFrequency ?? (event.repeatGroupId ? "legacy" : "");
  const [frequency, setFrequency] = useState<RepeatChoice>(initialFrequency);
  const [customUntil, setCustomUntil] = useState<string | null>(event.repeatUntil ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const repeatDates =
    frequency && frequency !== "legacy"
      ? calendarRepeatEndDates(startsAt.slice(0, 10), frequency)
      : null;
  const repeatUntil = repeatDates ? (customUntil ?? repeatDates.suggested) : "";
  const repeatChanged =
    frequency !== initialFrequency ||
    (Boolean(repeatDates) && repeatUntil !== (event.repeatUntil ?? ""));

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);

    try {
      const body: Record<string, unknown> = { scope };
      if (title.trim() !== event.title) body.title = title.trim();
      if (notes.trim() !== (event.notes ?? "")) {
        body.notes = notes.trim() || null;
      }
      if (allDay !== event.allDay) body.all_day = allDay;
      if (reminderMinutes !== event.reminderMinutes) body.reminder_minutes = reminderMinutes;
      if (location.trim() !== (event.location ?? "")) {
        body.location = location.trim() || null;
      }
      const colorChanged = color.toLowerCase() !== (originalColor ?? "").toLowerCase();
      if (colorChanged && !courseColorId) {
        body.color = color || null;
      }

      // 시간 계산 — 종일 모드에선 날짜만 받고 시각 부분 정규화
      const composeStart = (raw: string, dayMode: boolean) => {
        if (!dayMode) return raw;
        return `${raw.slice(0, 10)}T00:00`;
      };
      const composeEnd = (raw: string, dayMode: boolean) => {
        if (!raw) return "";
        if (!dayMode) return raw;
        return `${raw.slice(0, 10)}T23:59`;
      };

      const originalStartInput = isoToKstLocalInput(event.startsAt);
      const originalEndInput = event.endsAt ? isoToKstLocalInput(event.endsAt) : "";
      const startsChanged = startsAt !== originalStartInput || allDay !== event.allDay;
      const endsChanged = endsAt !== originalEndInput || allDay !== event.allDay;
      const requestedStart = startsChanged
        ? localInputToKstIso(composeStart(startsAt, allDay))
        : undefined;
      const requestedEnd = endsChanged
        ? endsAt
          ? localInputToKstIso(composeEnd(endsAt, allDay))
          : null
        : undefined;
      const proposed = resolveSingleEventTimes({
        originalStart: event.startsAt,
        originalEnd: event.endsAt,
        requestedStart,
        requestedEnd,
      });
      if (!proposed.ok) {
        setError(proposed.error);
        return;
      }
      if (requestedStart !== undefined) body.starts_at = proposed.startsAt;
      if (requestedEnd !== undefined) body.ends_at = proposed.endsAt;
      if (repeatChanged && frequency !== "legacy") {
        body.repeat = frequency ? { frequency, until: repeatUntil } : null;
        body.scope = "following";
      }

      if (courseColorId && colorChanged) {
        // An explicitly picked blue is distinct from the legacy lowercase auto-color marker.
        const courseColor = color.toUpperCase() || null;
        const response = await fetch(`/api/courses/${courseColorId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ color: courseColor }),
        });
        const result = await response.json();
        if (!response.ok || !result.ok) {
          setError(result.error ?? "과목 색상을 저장하지 못했어요.");
          return;
        }
        onCourseColorSaved(courseColor);
      }
      if (Object.keys(body).length <= 1) {
        onCancel();
        return;
      }

      const res = await fetch(`/api/events/${event.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error ?? "수정 실패");
        return;
      }
      // 옵티미스틱 patch — 부모가 즉시 UI 반영
      const patch: Partial<EventView> = {};
      if (typeof body.title === "string") patch.title = body.title;
      if (body.notes !== undefined) patch.notes = body.notes as string | null;
      if (typeof body.starts_at === "string") patch.startsAt = body.starts_at;
      if (requestedStart !== undefined || requestedEnd !== undefined)
        patch.endsAt = proposed.endsAt;
      if (body.all_day !== undefined) patch.allDay = body.all_day as boolean;
      if (body.location !== undefined) patch.location = body.location as string | null;
      if (body.color !== undefined) patch.color = body.color as string | null;
      if (body.reminder_minutes !== undefined)
        patch.reminderMinutes = body.reminder_minutes as number | null;
      if (repeatChanged && frequency !== "legacy") {
        patch.repeatFrequency = frequency || null;
        patch.repeatUntil = frequency ? repeatUntil : null;
        patch.repeatGroupId = frequency ? event.id : null;
        patch.repeatIndex = frequency ? 0 : null;
      }
      onSaved(patch);
    } catch (e) {
      setError(clientErrorMessage(e, "일정을 수정하지 못했어요."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="relative">
      {/* 우상단 액션 — float. 저장(체크) + 취소(X) 아이콘. 인스펙터 상세와 같은 위치라 자연 토글. */}
      <div className="absolute right-3 top-3 z-10 flex items-center gap-0.5">
        <button
          type="submit"
          disabled={busy}
          aria-label="저장"
          title="저장"
          className="inline-flex h-11 w-11 items-center justify-center rounded-[16px] text-[var(--color-apple-action)] transition-colors hover:bg-[var(--color-apple-action-soft)] disabled:opacity-40"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
            <title>저장</title>
            <path
              d="M2.5 7.5l3 3 6-7"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          aria-label="취소"
          title="취소"
          className="inline-flex h-11 w-11 items-center justify-center rounded-[16px] text-[var(--color-apple-muted)] transition-colors hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)] disabled:opacity-40"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
            <title>취소</title>
            <path
              d="M3.5 3.5l7 7M10.5 3.5l-7 7"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>

      <div className="flex flex-col px-6 pb-6 pt-6">
        {/* "편집 중" 헤드라인 — 인스펙터 상세의 headline 자리. action 컬러로 위계 1. */}
        <p
          className="text-[14px] wght-620"
          style={{ letterSpacing: "-0.006em", color: "var(--color-apple-action)" }}
        >
          편집 중
        </p>

        {/* 제목 — borderless display input. 상세의 h3 자리 그대로. */}
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          maxLength={120}
          placeholder="제목"
          className="mt-2 w-full border-0 bg-transparent p-0 pr-16 text-[22px] leading-[1.2] wght-600 text-[var(--color-apple-ink)] outline-none placeholder:wght-450 placeholder:text-[var(--color-apple-muted)]/55"
          style={{ letterSpacing: "-0.018em" }}
        />

        {/* 플로잉 폼 — 라벨 컬럼 X. underline-only 톤. */}
        <div className="mt-5 flex flex-col">
          <AllDaySwitch checked={allDay} onChange={setAllDay} />
          <div className="border-t border-[var(--color-apple-hairline-soft)]">
            <input
              type={allDay ? "date" : "datetime-local"}
              value={allDay ? startsAt.slice(0, 10) : startsAt}
              onChange={(e) => {
                const value = e.target.value;
                const next = allDay && value ? `${value}T00:00` : value;
                if (startsAt && next && endsAt && !allDay) {
                  const shift =
                    Date.parse(localInputToKstIso(next)) - Date.parse(localInputToKstIso(startsAt));
                  setEndsAt(
                    isoToKstLocalInput(
                      new Date(Date.parse(localInputToKstIso(endsAt)) + shift).toISOString(),
                    ),
                  );
                } else if (startsAt && next && endsAt && allDay) {
                  const shift =
                    dateKeyToDayNumber(next.slice(0, 10)) -
                    dateKeyToDayNumber(startsAt.slice(0, 10));
                  setEndsAt(`${addDaysToDateKey(endsAt.slice(0, 10), shift)}T23:59`);
                }
                setStartsAt(next);
              }}
              required
              aria-label={allDay ? "시작 날짜" : "시작 시간"}
              className="w-full border-0 bg-transparent py-3 text-[15px] tabular-nums text-[var(--color-apple-ink)] outline-none"
              style={{ letterSpacing: "-0.012em" }}
            />
          </div>
          <div className="border-t border-[var(--color-apple-hairline-soft)]">
            <input
              type={allDay ? "date" : "datetime-local"}
              value={allDay ? endsAt.slice(0, 10) : endsAt}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) {
                  setEndsAt("");
                  return;
                }
                if (allDay) setEndsAt(`${v}T23:59`);
                else setEndsAt(v);
              }}
              aria-label={allDay ? "종료 날짜" : "종료 시간"}
              placeholder="종료 시간 추가"
              className="w-full border-0 bg-transparent py-3 text-[15px] tabular-nums text-[var(--color-apple-ink)] outline-none placeholder:wght-450 placeholder:text-[var(--color-apple-muted)]/55"
              style={{ letterSpacing: "-0.012em" }}
            />
          </div>
          {/* 위치 */}
          <div className="border-t border-[var(--color-apple-hairline-soft)]">
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              maxLength={200}
              placeholder="위치, 예: 강의실, 카페, 온라인 링크"
              className="w-full border-0 bg-transparent py-3 text-[15px] wght-450 text-[var(--color-apple-ink)] outline-none placeholder:text-[var(--color-apple-muted)]/55"
              style={{ letterSpacing: "-0.012em" }}
            />
          </div>
          <EventColorField
            value={color}
            effectiveColor={eventColor({ ...event, color: null })}
            course={
              event.courseName ? { name: event.courseName, color: event.courseColor } : undefined
            }
            updatesCourse={Boolean(courseColorId)}
            onChange={setColor}
          />
          {event.kind !== "class" && !event.recurrenceRule && (
            <RepeatField
              frequency={frequency}
              dates={repeatDates}
              until={repeatUntil}
              validate={repeatChanged}
              onUntilChange={setCustomUntil}
              onFrequencyChange={(next) => {
                setFrequency(next);
                setCustomUntil(next === initialFrequency ? (event.repeatUntil ?? null) : null);
              }}
            />
          )}
          {repeatChanged && event.repeatGroupId && (
            <p className="mb-2 text-xs text-fg-muted">
              {frequency
                ? "반복 변경은 이 일정부터 적용돼요."
                : "이 일정 뒤의 반복 일정이 삭제돼요."}
            </p>
          )}
          {!repeatChanged && (isRecurringClass || event.repeatGroupId) && (
            <div className="border-t border-line">
              <RepeatScope
                action="수정"
                classSeries={isRecurringClass}
                value={scope}
                onChange={setScope}
              />
            </div>
          )}
          <ReminderField value={reminderMinutes} onChange={setReminderMinutes} allDay={allDay} />
          <div className="border-t border-[var(--color-apple-hairline-soft)]">
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              maxLength={2000}
              placeholder="메모"
              className="w-full resize-y border-0 bg-transparent py-3 text-[15px] leading-[1.55] wght-450 text-[var(--color-apple-ink)] outline-none placeholder:text-[var(--color-apple-muted)]/55"
              style={{ letterSpacing: "-0.012em" }}
            />
          </div>
        </div>

        {!allDay && <EventConflictNotice start={startsAt} end={endsAt} ignoreId={event.id} />}
        {error && (
          <p className="mt-4 rounded-[16px] bg-[var(--color-urgent-soft)] px-3 py-2 text-[14px] wght-560 text-[var(--color-urgent-strong)]">
            {error}
          </p>
        )}

        {busy && (
          <p className="mt-3 text-[13px] wght-450 text-[var(--color-apple-muted)]">저장 중…</p>
        )}
      </div>
    </form>
  );
}

/**
 * CompactField (좌측 라벨 컬럼) 폐기 — 사용자 강요 (2026-05-23):
 *   "라벨 컬럼 만들지 마. Apple식 placeholder-only flowing form으로 가."
 * EventCreateForm·EventEditForm 모두 borderless underline-only flowing form으로 전환.
 */

function buildMonthCells(year: number, month: number, todayKey: string): MonthCell[] {
  const firstDay = new Date(Date.UTC(year, month, 1));
  const startWeekday = firstDay.getUTCDay();
  const start = new Date(Date.UTC(year, month, 1 - startWeekday));
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cellCount = Math.ceil((startWeekday + daysInMonth) / 7) * 7;

  const cells: MonthCell[] = [];
  for (let i = 0; i < cellCount; i += 1) {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i);
    const iso = isoDate(d);
    cells.push({
      date: d,
      iso,
      inMonth: d.getUTCMonth() === month,
      isToday: iso === todayKey,
    });
  }
  return cells;
}

function monthStartDateKey(year: number, zeroBasedMonth: number): string {
  const date = new Date(Date.UTC(year, zeroBasedMonth, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function mergeEventsById(previous: EventView[], incoming: EventView[]): EventView[] {
  const byId = new Map(previous.map((event) => [event.id, event]));
  for (const event of incoming) byId.set(event.id, event);
  return [...byId.values()].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

function replaceEventsInRange(
  previous: EventView[],
  incoming: EventView[],
  fromDateKey: string,
  toDateKey: string,
): EventView[] {
  const outsideRange = previous.filter((event) => {
    const { start, end } = eventDateRange(event);
    return !(start < toDateKey && end >= fromDateKey);
  });
  return mergeEventsById(outsideRange, incoming);
}

/** 종일 다일 일정은 시작일 한 칸에만 숨지 않고 걸쳐 있는 모든 날짜에 표시한다. */
function scaleLabel(scale: CalendarScale): string {
  if (scale === "day") return "날짜";
  if (scale === "week") return "주";
  if (scale === "agenda") return "30일";
  if (scale === "year") return "연도";
  return "달";
}

function isoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function AllDaySwitch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 w-full items-center justify-between border-t border-[var(--color-apple-hairline-soft)] text-left text-sm text-fg focus-visible:outline-2 focus-visible:outline-[var(--color-apple-action)]"
    >
      종일
      <span
        aria-hidden
        className={`inline-flex h-5 w-8 items-center rounded-[16px] transition-colors ${checked ? "bg-[var(--color-apple-action)]" : "bg-[var(--color-apple-hairline)]"}`}
      >
        <span
          className={`h-4 w-4 rounded-[16px] bg-white shadow transition-transform motion-reduce:transition-none ${checked ? "translate-x-3.5" : "translate-x-0.5"}`}
        />
      </span>
    </button>
  );
}

function localClock(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * 새 일정 직접 추가 폼 — class kind는 받지 않음 (시간표 import 흐름이 따로).
 *
 * 시작 시간 default = 오늘 오후 9시 (학생이 가장 자주 쓰는 마감 시간대).
 * 종료는 기본 비워둠 — 시험·과제·발표는 보통 마감 시점만 의미 있음.
 */
function EventCreateForm({
  open,
  courses,
  prefillDateIso,
  prefillEndDateIso,
  prefillMinute,
  onClose,
  onSaved,
}: {
  open: boolean;
  courses: CourseOption[];
  /** "YYYY-MM-DD" — 캘린더에서 특정 날짜 선택 후 추가 흐름. null이면 오늘. */
  prefillDateIso?: string | null;
  /** 드래그로 잡은 종료 날짜 — start와 다르면 사용자가 범위 잡은 것 */
  prefillEndDateIso?: string | null;
  /** 주/일 시간 그리드에서 누른 KST 자정 기준 분. */
  prefillMinute?: number | null;
  onClose: () => void;
  onSaved: (result: DraftSaveResult) => void;
}) {
  const defaultStart = `${prefillDateIso ?? kstDateKey(new Date())}T${localClock(prefillMinute ?? 21 * 60)}`;
  const defaultEnd = prefillEndDateIso
    ? `${prefillEndDateIso}T23:59`
    : prefillDateIso && prefillMinute != null
      ? `${prefillMinute >= 1380 ? addDaysToDateKey(prefillDateIso, 1) : prefillDateIso}T${localClock((prefillMinute + 60) % 1440)}`
      : "";

  // 기본 모드는 AI 입력. prefill (캘린더 셀 클릭 후 추가) 흐름은 수동 폼이 자연스러움.
  // 사용자가 명시한 날짜에 한 건 추가 의도가 명확하니 AI를 굳이 거치게 하지 않음.
  const [manualEntry, setManualEntry] = useState(false);
  const manualMode = Boolean(prefillDateIso) || manualEntry;
  const panelDirty = useRef(false);
  const trackPanel = useCallback((dirty: boolean) => {
    panelDirty.current = dirty;
  }, []);

  // No forced choice: the kind follows the title ("중간고사" → 시험) until the user taps one.
  const [kind, setKind] = useState<"exam" | "assignment" | "presentation" | "etc" | "">("");
  const [frequency, setFrequency] = useState<CalendarRepeatFrequency | "">("");
  const [customRepeatUntil, setCustomRepeatUntil] = useState<string | null>(null);
  const requestId = useRef<string | null>(null);
  const [title, setTitle] = useState("");
  const [courseId, setCourseId] = useState<string>("");
  const [startsAt, setStartsAt] = useState(defaultStart);
  const [endsAt, setEndsAt] = useState(defaultEnd);
  const [allDay, setAllDay] = useState(Boolean(prefillEndDateIso));
  const [location, setLocation] = useState("");
  /** "" (자동 — courseColor 또는 kind fallback) | "#RRGGBB". */
  const [color, setColor] = useState<string>("");
  const [notes, setNotes] = useState("");
  const [reminderMinutes, setReminderMinutes] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const effectiveKind = kind || inferEventKind(title);
  const repeatDates = frequency ? calendarRepeatEndDates(startsAt.slice(0, 10), frequency) : null;
  const repeatUntil = repeatDates ? (customRepeatUntil ?? repeatDates.suggested) : "";

  // prefillDateIso 또는 defaultStart 바뀌면(=다른 날짜로 다시 열림) startsAt 동기화
  useEffect(() => {
    setStartsAt(defaultStart);
  }, [defaultStart]);
  useEffect(() => {
    setEndsAt(defaultEnd);
    setAllDay(Boolean(prefillEndDateIso));
  }, [defaultEnd, prefillEndDateIso]);

  function reset() {
    setManualEntry(false);
    setKind("");
    setFrequency("");
    setCustomRepeatUntil(null);
    requestId.current = null;
    setTitle("");
    setCourseId("");
    setStartsAt(defaultStart);
    setEndsAt("");
    setAllDay(false);
    setLocation("");
    setColor("");
    setNotes("");
    setReminderMinutes(null);
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const trimmed = title.trim();
    if (!trimmed) {
      setError("제목을 적어주세요");
      return;
    }
    setBusy(true);
    try {
      // 종일이면 시각 부분을 그 날 KST 00:00 / 23:59로 정규화 — 백엔드는 timestamptz라
      // 정확한 시점이 박혀 있어야 하지만 UI는 allDay 플래그로 시각 안 보여줌.
      const startsIso = (() => {
        if (!allDay) return localInputToKstIso(startsAt);
        const dateOnly = startsAt.slice(0, 10); // YYYY-MM-DD
        return localInputToKstIso(`${dateOnly}T00:00`);
      })();
      const endsIso = (() => {
        if (!endsAt) return null;
        if (!allDay) return localInputToKstIso(endsAt);
        const dateOnly = endsAt.slice(0, 10);
        return localInputToKstIso(`${dateOnly}T23:59`);
      })();
      const rangeError = validateEventRange(startsIso, endsIso);
      if (rangeError) {
        setError(rangeError);
        return;
      }

      if (frequency) {
        const result = buildRepeatOccurrences({
          startsAt: startsIso,
          endsAt: endsIso,
          frequency,
          until: repeatUntil,
        });
        if (result.error) {
          setError(result.error);
          return;
        }
      }
      requestId.current ??= crypto.randomUUID();
      const body: Record<string, unknown> = {
        request_id: requestId.current,
        kind: effectiveKind,
        title: trimmed,
        starts_at: startsIso,
        notes: notes.trim() || null,
        all_day: allDay,
        reminder_minutes: reminderMinutes,
      };
      if (courseId) body.course_id = courseId;
      if (frequency) body.repeat = { frequency, until: repeatUntil };
      if (endsIso) body.ends_at = endsIso;
      if (location.trim()) body.location = location.trim();
      if (color) body.color = color;

      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setError(json.error ?? "일정을 추가하지 못했어요.");
        return;
      }
      reset();
      onSaved({
        startsAt: json.event?.startsAt ?? startsIso,
        allDay,
        count: json.count ?? 1,
        complete: true,
      });
    } catch {
      setError("일정을 저장하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  const course = courses.find((item) => item.id === courseId);

  // A tap beside the sheet closes it, so ask before typed words go with it.
  async function dismiss() {
    if (busy) return;
    const typed = manualMode
      ? Boolean(title.trim() || notes.trim() || location.trim())
      : panelDirty.current;
    if (typed) {
      const leave = await ask({
        title: "적던 일정을 버릴까요?",
        description: "아직 캘린더에 넣지 않았어요.",
        confirmLabel: "버리기",
        destructive: true,
      });
      if (!leave) return;
    }
    panelDirty.current = false;
    reset();
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={() => void dismiss()}
      // AI 모드: header 안 그림. 패널 자체가 popover 톤(헤더 X, 본문 padding 자기 책임).
      // manual 모드: chromeless로 통일 — macOS Calendar 새 이벤트 popover처럼 그릇 없이 콘텐츠가 헤더.
      // 사용자 요청 (2026-05-23): "폼 좀 더 타이트하게" — 440px sm 사이즈로 압축.
      chromeless
      size="sm"
      title={manualMode ? "새 일정" : "문장으로 일정 추가"}
    >
      {!manualMode ? (
        <EventAIDraftPanel
          courses={courses}
          busy={busy}
          setBusy={setBusy}
          onClose={() => void dismiss()}
          onDirtyChange={trackPanel}
          onDone={(result) => {
            if (result.complete) reset();
            onSaved(result);
          }}
          onSwitchToManual={() => setManualEntry(true)}
        />
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 px-5 py-5">
          {/* 사용자 강요 (2026-05-23): "라벨 컬럼 만들지 마. Apple식 placeholder-only flowing form".
            Apple Calendar 새 이벤트 popover처럼 — 라벨 없이 placeholder만으로 의도 전달. */}

          {/* 제목 — borderless display input. 가장 큰 위계. */}
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            maxLength={120}
            placeholder="새 일정"
            className="min-h-11 w-full border-0 bg-transparent p-0 text-[20px] leading-[1.2] wght-600 text-[var(--color-apple-ink)] outline-none placeholder:wght-450 placeholder:text-[var(--color-apple-muted)]/55"
            style={{ letterSpacing: "-0.018em" }}
          />

          {/* 카테고리 — 좌측 점·동그라미 없음. 활성시 컬러 채워진 chip, 비활성은 hairline.
            Apple은 카테고리 별 색을 input 자체에 반영하지만 우리는 학생 톤으로 chip 유지. */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["exam", "시험"],
                ["assignment", "과제"],
                ["presentation", "발표"],
                ["etc", "기타"],
              ] as const
            ).map(([k, label]) => {
              const c = KIND_FALLBACK_COLOR[k];
              const isActive = effectiveKind === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKind(k)}
                  aria-pressed={isActive}
                  className={
                    isActive
                      ? "min-h-11 rounded-[16px] px-3 py-[5px] text-[14px] wght-620 text-white transition-colors"
                      : "min-h-11 rounded-[16px] bg-group px-3 py-[5px] text-[14px] wght-560 text-[var(--color-apple-muted)] transition-colors hover:text-[var(--color-apple-ink)]"
                  }
                  style={isActive ? { backgroundColor: c } : undefined}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* 플로잉 폼 — 라벨 컬럼 X. placeholder가 라벨 역할. 모든 input이 borderless underline.
            Apple Calendar의 "위치 또는 영상 통화 추가", "2026. 5. 19. ..." 식 placeholder-only. */}
          <div className="flex flex-col">
            <AllDaySwitch checked={allDay} onChange={setAllDay} />
            {/* 시간 시작 */}
            <div className="border-t border-[var(--color-apple-hairline-soft)]">
              <input
                type={allDay ? "date" : "datetime-local"}
                value={allDay ? startsAt.slice(0, 10) : startsAt}
                onChange={(e) => {
                  const v = e.target.value;
                  const next = allDay ? `${v}T00:00` : v;
                  // Moving the start carries the end along, so the length stays as it was.
                  // All-day compares dates only; a hidden clock time must not pull the end back.
                  const previous = allDay ? `${startsAt.slice(0, 10)}T00:00` : startsAt;
                  setEndsAt((end) => shiftEndWithStart(previous, next, end));
                  setStartsAt(next);
                }}
                required
                aria-label={allDay ? "시작 날짜" : "시작 시간"}
                className="w-full border-0 bg-transparent py-2.5 text-[15px] tabular-nums text-[var(--color-apple-ink)] outline-none"
                style={{ letterSpacing: "-0.012em" }}
              />
            </div>
            {/* 시간 종료 */}
            <div className="border-t border-[var(--color-apple-hairline-soft)]">
              <input
                type={allDay ? "date" : "datetime-local"}
                value={allDay ? endsAt.slice(0, 10) : endsAt}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) {
                    setEndsAt("");
                    return;
                  }
                  if (allDay) setEndsAt(`${v}T23:59`);
                  else setEndsAt(v);
                }}
                aria-label={allDay ? "종료 날짜" : "종료 시간"}
                placeholder="종료 시간 추가"
                className="w-full border-0 bg-transparent py-2.5 text-[15px] tabular-nums text-[var(--color-apple-ink)] outline-none placeholder:wght-450 placeholder:text-[var(--color-apple-muted)]/55"
                style={{ letterSpacing: "-0.012em" }}
              />
            </div>
            {/* 위치 */}
            <div className="border-t border-[var(--color-apple-hairline-soft)]">
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                maxLength={200}
                placeholder="위치, 예: 강의실, 카페, 온라인 링크"
                className="w-full border-0 bg-transparent py-2.5 text-[15px] wght-450 text-[var(--color-apple-ink)] outline-none placeholder:text-[var(--color-apple-muted)]/55"
                style={{ letterSpacing: "-0.012em" }}
              />
            </div>
            <EventColorField
              value={color}
              effectiveColor={KIND_FALLBACK_COLOR[effectiveKind]}
              course={course}
              onChange={setColor}
            />
            {/* 강의 선택 */}
            {courses.length > 0 && (
              <div className="border-t border-[var(--color-apple-hairline-soft)]">
                <select
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value)}
                  aria-label="강의"
                  className="w-full appearance-none border-0 bg-transparent py-2.5 text-[15px] wght-450 text-[var(--color-apple-ink)] outline-none"
                  style={{ letterSpacing: "-0.012em" }}
                >
                  <option value="">강의 선택 (선택사항)</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <RepeatField
              frequency={frequency}
              dates={repeatDates}
              until={repeatUntil}
              onUntilChange={setCustomRepeatUntil}
              onFrequencyChange={(next) => {
                if (next !== "legacy") setFrequency(next);
                setCustomRepeatUntil(null);
              }}
            />
            <ReminderField value={reminderMinutes} onChange={setReminderMinutes} allDay={allDay} />
            {/* 메모 */}
            <div className="border-t border-[var(--color-apple-hairline-soft)]">
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                maxLength={2000}
                placeholder="메모, 예: 제출 형식, 범위, 쪽수"
                className="w-full resize-none border-0 bg-transparent py-2.5 text-[15px] leading-[1.5] wght-450 text-[var(--color-apple-ink)] outline-none placeholder:text-[var(--color-apple-muted)]/55"
                style={{ letterSpacing: "-0.012em" }}
              />
            </div>
          </div>

          {!allDay && title.trim() && (
            <EventConflictNotice
              start={startsAt}
              end={endsAt}
              frequency={frequency || undefined}
              until={repeatUntil}
            />
          )}

          {error && (
            <p className="rounded-[16px] bg-[var(--color-urgent-soft)] px-3 py-2 text-[14px] wght-560 text-[var(--color-urgent-strong)]">
              {error}
            </p>
          )}

          {/* 액션 — macOS Calendar 새 이벤트 popover 톤. 좌측 취소(텍스트 링크), 우측 "추가" pill 액션.
            사용자 피드백 (2026-05-23): 양쪽 모두 회색 박스라 어색 → 취소는 borderless 텍스트로, 추가는 그대로. */}
          <div className="-mx-1 mt-1 flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                if (busy) return;
                reset();
                onClose();
              }}
              disabled={busy}
              className="min-h-11 rounded-[16px] px-4 text-[15px] wght-500 text-[var(--color-apple-muted)] transition-colors hover:text-[var(--color-apple-ink)] disabled:opacity-50"
              style={{ letterSpacing: "-0.012em" }}
            >
              취소
            </button>
            <button
              type="submit"
              disabled={busy || !title.trim()}
              className="min-h-11 rounded-full bg-action px-4 py-1.5 text-[15px] wght-620 text-on-action transition-opacity hover:opacity-90 disabled:opacity-40"
              style={{ letterSpacing: "-0.012em" }}
            >
              {busy ? "추가 중…" : "추가"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

/**
 * Quick moves and copies only for one-off personal events; series and classes go through the
 * editor, and assignment deadlines stay in step with the assignment tool.
 */
function isQuickMovable(event: EventView): boolean {
  return (
    event.kind !== "class" &&
    !event.academicSource &&
    !event.repeatGroupId &&
    !event.assignmentProjectId
  );
}
