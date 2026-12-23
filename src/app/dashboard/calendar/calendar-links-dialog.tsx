"use client";

import { CalendarPlus, Download, FileUp, Link2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Modal } from "@/components/modal";
import { clientErrorMessage } from "@/lib/client-error";

const rowClass =
  "flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-sm wght-560 text-fg hover:bg-surface-strong";

export function CalendarLinksDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [subscription, setSubscription] = useState(false);
  const [feed, setFeed] = useState<{ issuedAt: string | null; address: string }>({
    issuedAt: null,
    address: "",
  });
  const { issuedAt, address } = feed;
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !subscription) return;
    const controller = new AbortController();
    setReady(false);
    setError("");
    void (async () => {
      try {
        const response = await fetch("/api/calendar/subscription", { signal: controller.signal });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error);
        setFeed((previous) =>
          previous.issuedAt === body.issuedAt ? previous : { issuedAt: body.issuedAt, address: "" },
        );
        setReady(true);
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(clientErrorMessage(cause, "구독 정보를 불러오지 못했어요."));
        }
      }
    })();
    return () => controller.abort();
  }, [open, subscription]);

  function close() {
    if (loading) return;
    setSubscription(false);
    setReady(false);
    setCopied(false);
    setError("");
    onClose();
  }

  async function change(method: "POST" | "DELETE") {
    if (loading || !ready) return;
    setLoading(true);
    setError("");
    setCopied(false);
    try {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (method === "POST" && issuedAt) headers["if-match"] = issuedAt;
      const response = await fetch("/api/calendar/subscription", { method, headers });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setFeed({
        issuedAt: body.issuedAt,
        address: body.path ? new URL(body.path, window.location.origin).href : "",
      });
    } catch (cause) {
      setError(clientErrorMessage(cause, "구독 설정을 바꾸지 못했어요."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={subscription ? "외부 캘린더 구독" : "가져오기·연동"}
      initialFocus="dialog"
      size="sm"
    >
      {!subscription ? (
        <div className="grid gap-1">
          <Link href="/dashboard/calendar/import?kind=timetable" className={rowClass}>
            <CalendarPlus size={19} aria-hidden /> 시간표 가져오기
          </Link>
          <Link href="/dashboard/calendar/import?kind=syllabus" className={rowClass}>
            <FileUp size={19} aria-hidden /> 강의계획서에서 일정 가져오기
          </Link>
          <button type="button" onClick={() => setSubscription(true)} className={rowClass}>
            <Link2 size={19} aria-hidden /> Google·Apple 캘린더에 연결
          </button>
          <a href="/api/export/calendar" download className={rowClass}>
            <Download size={19} aria-hidden /> 일정 파일 내려받기 (.ics)
          </a>
        </div>
      ) : (
        <div className="space-y-4 text-sm leading-relaxed" aria-busy={loading}>
          <p className="text-fg-muted">
            arch에서 확정한 일정의 제목과 시간이 읽기 전용으로 공유돼요. 업데이트 시점은 연결한
            캘린더에 따라 달라요. 이 주소는 받는 캘린더에만 붙여 넣으세요.
          </p>
          {!ready && !error && <p role="status">구독 정보를 확인하는 중이에요.</p>}
          {error && (
            <p role="alert" className="text-[var(--color-urgent-strong)]">
              {error}
            </p>
          )}
          {ready && (
            <div className="space-y-3">
              {address ? (
                <>
                  <label className="block font-semibold">
                    구독 주소
                    <input
                      value={address}
                      readOnly
                      onFocus={(event) => event.currentTarget.select()}
                      className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-base font-normal text-fg"
                    />
                  </label>
                  <button
                    type="button"
                    className="min-h-11 rounded-lg bg-[var(--color-apple-action)] px-4 font-semibold text-on-accent"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(address);
                        setCopied(true);
                      } catch {
                        setError("주소를 선택한 뒤 직접 복사해 주세요.");
                      }
                    }}
                  >
                    주소 복사
                  </button>
                  <span className="ml-2" role="status">
                    {copied ? "복사했어요" : ""}
                  </span>
                </>
              ) : (
                <>
                  {issuedAt && <p>이미 구독 중이에요. 새 주소를 발급하면 이전 주소가 해제돼요.</p>}
                  <button
                    type="button"
                    onClick={() => void change("POST")}
                    disabled={loading}
                    className="min-h-11 rounded-lg bg-[var(--color-apple-action)] px-4 font-semibold text-on-accent disabled:opacity-60"
                  >
                    {issuedAt ? "새 주소 발급" : "구독 주소 만들기"}
                  </button>
                </>
              )}
              <div className="grid gap-2 rounded-lg bg-surface-strong p-3 text-fg">
                <p>
                  <strong>Google Calendar</strong> · 컴퓨터에서 다른 캘린더 → URL로 추가
                </p>
                <p>
                  <strong>Apple 캘린더</strong> · 캘린더 → 캘린더 추가 → 구독 캘린더 추가
                </p>
              </div>
              {issuedAt && (
                <button
                  type="button"
                  onClick={() => void change("DELETE")}
                  disabled={loading}
                  className="min-h-11 rounded-lg px-3 text-[var(--color-urgent-strong)] hover:bg-surface-strong disabled:opacity-60"
                >
                  구독 해제
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
