"use client";

import { Flag } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { OperationReportContext } from "@/lib/operation-incident";

export function OperationReport({ context }: { context: OperationReportContext }) {
  const id = useId();
  const requestId = useRef<string | null>(null);
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  async function submit() {
    if (state !== "idle") return;
    setState("sending");
    setError("");
    try {
      requestId.current ??= crypto.randomUUID();
      const response = await fetch("/api/operation-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...context,
          ...(context.source === "upload"
            ? { filename: context.filename?.slice(0, 300), error: context.error.slice(0, 1600) }
            : {}),
          requestId: requestId.current,
          notes,
        }),
      });
      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(result?.error ?? "제보를 보내지 못했어요.");
      }
      setState("sent");
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "인터넷 연결을 확인한 뒤 다시 보내 주세요."
          : err instanceof Error
            ? err.message
            : "제보를 보내지 못했어요.",
      );
      setState("idle");
    }
  }

  if (state === "sent") {
    return (
      <p role="status" className="self-center text-sm font-medium text-emerald-700">
        오류 제보를 보냈어요.
      </p>
    );
  }

  return (
    <div className={open ? "w-full max-w-lg text-left" : ""}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={state === "sending"}
        onClick={() => setOpen(!open)}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-semibold text-fg hover:bg-surface-strong"
      >
        <Flag aria-hidden size={15} />
        오류 제보
      </button>
      {open && (
        <div id={id} className="mt-2 rounded-lg border border-line bg-surface p-3 text-fg">
          <p className="text-xs leading-relaxed text-fg-muted">
            파일명과 오류 메시지가 관리자에게 전달돼요. 비밀번호는 적지 마세요.
          </p>
          <label htmlFor={`${id}-notes`} className="mt-3 block text-sm font-medium">
            오류가 난 상황 (선택)
          </label>
          <textarea
            id={`${id}-notes`}
            rows={3}
            maxLength={1000}
            disabled={state === "sending"}
            value={notes}
            onChange={(event) => setNotes(event.currentTarget.value)}
            className="mt-1.5 w-full resize-y rounded-md border border-line bg-white px-3 py-2 text-base"
          />
          {error && (
            <p role="alert" className="mt-2 text-sm text-red-700">
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={state === "sending"}
            onClick={submit}
            className="mt-2 min-h-11 rounded-lg bg-neutral-900 px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            {state === "sending" ? "보내는 중…" : "제보 보내기"}
          </button>
        </div>
      )}
    </div>
  );
}
