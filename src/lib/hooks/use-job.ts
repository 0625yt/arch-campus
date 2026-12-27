"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clientErrorMessage } from "@/lib/client-error";
import type { getBrowserSupabase } from "@/lib/supabase/client";

export type ClientJobStatus = "pending" | "running" | "done" | "error" | "cancelled";

export interface ClientJobView {
  id: string;
  tool: string;
  status: ClientJobStatus;
  materialId: string | null;
  result: Record<string, unknown> | null;
  errorMessage: string | null;
  checkpointStage: string;
  checkpointProgress: number;
  checkpointMessage: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  cost?: number;
}

const TERMINAL_STATUSES: ClientJobStatus[] = ["done", "error", "cancelled"];
const FALLBACK_POLL_MS = 4000; // Realtime 끊겼을 때 fallback
const INITIAL_RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 16000];

class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

/** fetch() rejects with TypeError on network failure. */
function isTransient(e: unknown): boolean {
  return e instanceof TypeError || (e instanceof HttpError && e.status >= 500);
}

/**
 * 작업 상태 — Realtime 구독 (1순위) + REST polling (fallback).
 *
 * 동작:
 *   1) jobId 들어오면 GET /api/jobs/{id} 1회 — 페이지 진입 시점에 이미 끝났을 수 있음
 *   2) terminal 상태면 거기서 끝. 첫 조회가 네트워크·5xx로 실패하면 backoff로 최대 5회 재시도
 *   3) 아니면 Supabase Realtime postgres_changes 구독 — jobs row update 즉시 push
 *   4) Realtime이 끊기거나 fallback 모드면 4초 polling으로 떨어짐
 *   5) terminal 상태 받으면 구독·polling 모두 정리
 *
 * 왜 fallback polling이 필요한가:
 *   - Realtime 연결이 끊겼다 살아나는 짧은 구간에 update 누락 가능
 *   - 4초 polling은 1.5초 시절의 1/3 빈도 — 안전망이지 주력 아님
 *
 * RLS 의존:
 *   - jobs 테이블 RLS가 owner_id로 필터하므로 다른 사용자 잡은 구독해도 row 안 받음
 *   - 마이그레이션 0015에서 publication 활성화 필요
 */
export function useJob(jobId: string | null) {
  const [job, setJob] = useState<ClientJobView | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(jobId));
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Realtime channel은 inner async에서 만들어지므로 ref로 보관 → effect cleanup에서 제거.
  // 이걸 안 하면 jobId 변경·언마운트 시 channel이 누적돼 누수.
  const channelRef = useRef<ReturnType<ReturnType<typeof getBrowserSupabase>["channel"]> | null>(
    null,
  );
  const supabaseRef = useRef<ReturnType<typeof getBrowserSupabase> | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt reruns the same lookup.
  useEffect(() => {
    if (!jobId) {
      setJob(null);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    async function fetchOnce(): Promise<ClientJobView | null> {
      const r = await fetch(`/api/jobs/${jobId}`, { cache: "no-store" });
      if (!r.ok) throw new HttpError(r.status);
      const j = (await r.json()) as { ok: boolean; job?: ClientJobView; error?: string };
      if (!j.ok || !j.job) throw new Error(j.error ?? "응답 형식 오류");
      return j.job;
    }

    let finished = false;
    function releaseRealtime() {
      if (channelRef.current && supabaseRef.current) {
        void supabaseRef.current.removeChannel(channelRef.current);
      }
      channelRef.current = null;
    }

    function applyJob(next: ClientJobView): boolean {
      if (cancelled || finished) return true;
      setJob(next);
      if (TERMINAL_STATUSES.includes(next.status)) {
        setLoading(false);
        // Done: stop polling and drop the Realtime channel; late callbacks are ignored above.
        finished = true;
        if (fallbackTimerRef.current) {
          clearTimeout(fallbackTimerRef.current);
          fallbackTimerRef.current = null;
        }
        releaseRealtime();
        return true; // 끝
      }
      return false;
    }

    function scheduleFallbackPoll() {
      if (cancelled || finished) return;
      fallbackTimerRef.current = setTimeout(async () => {
        try {
          const next = await fetchOnce();
          if (next && applyJob(next)) return;
          scheduleFallbackPoll();
        } catch (e) {
          if (cancelled || finished) return;
          // Signed out or job gone: retrying cannot succeed.
          if (e instanceof HttpError && (e.status === 401 || e.status === 404)) {
            finished = true;
            releaseRealtime();
            setError(e.message);
            setLoading(false);
            return;
          }
          // network 일시 오류는 다음 tick에서 재시도 — error UI 띄우지 않음
          scheduleFallbackPoll();
        }
      }, FALLBACK_POLL_MS);
    }

    async function fetchInitial(): Promise<ClientJobView | null> {
      for (let attempt = 0; ; attempt++) {
        try {
          return await fetchOnce();
        } catch (e) {
          const delay = INITIAL_RETRY_DELAYS_MS[attempt];
          if (cancelled || delay === undefined || !isTransient(e)) throw e;
          await new Promise<void>((resolve) => {
            fallbackTimerRef.current = setTimeout(resolve, delay);
          });
        }
      }
    }

    // 1) 초기 fetch
    (async () => {
      try {
        const initial = await fetchInitial();
        if (!initial) return;
        if (applyJob(initial)) return;
      } catch (e) {
        if (cancelled) return;
        setError(
          clientErrorMessage(e, "작업 진행 상황을 확인하지 못했어요. 잠시 후 다시 시도해 주세요."),
        );
        setLoading(false);
        return;
      }

      if (cancelled) return;

      // 2) Polling safety net starts first, so a slow or failed Supabase chunk never leaves
      // the view stuck on "running".
      scheduleFallbackPoll();

      // 3) Realtime 구독 — channelRef에 박아두면 effect cleanup이 안전하게 해제.
      // Supabase client is loaded on demand so it stays out of the page's initial JS.
      let supabase: ReturnType<typeof getBrowserSupabase>;
      try {
        supabase = (await import("@/lib/supabase/client")).getBrowserSupabase();
      } catch {
        return; // Chunk load failed (offline, new deploy): polling finishes the job view.
      }
      if (cancelled || finished) return;
      supabaseRef.current = supabase;
      const channel = supabase
        .channel(`job:${jobId}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "jobs",
            filter: `id=eq.${jobId}`,
          },
          (payload) => {
            const r = payload.new as Record<string, unknown>;
            const next: ClientJobView = {
              id: String(r.id),
              tool: String(r.tool),
              status: r.status as ClientJobStatus,
              materialId: (r.material_id as string | null) ?? null,
              result: (r.result as Record<string, unknown> | null) ?? null,
              errorMessage: (r.error_message as string | null) ?? null,
              checkpointStage: String(r.checkpoint_stage ?? "processing"),
              checkpointProgress: Number(r.checkpoint_progress ?? 15),
              checkpointMessage: (r.checkpoint_message as string | null) ?? null,
              startedAt: (r.started_at as string | null) ?? null,
              finishedAt: (r.finished_at as string | null) ?? null,
              cost: typeof r.cost_usd === "number" ? r.cost_usd : undefined,
            };
            applyJob(next);
          },
        )
        .subscribe();
      channelRef.current = channel;
    })().catch(() => {});

    return () => {
      cancelled = true;
      if (fallbackTimerRef.current) {
        clearTimeout(fallbackTimerRef.current);
        fallbackTimerRef.current = null;
      }
      releaseRealtime();
    };
  }, [jobId, attempt]);

  /** Looks the same job up again after `error`, without starting new work. */
  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  return { job, loading, error, retry };
}
