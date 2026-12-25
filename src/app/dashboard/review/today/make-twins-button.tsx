"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { clientErrorMessage } from "@/lib/client-error";

/** Makes today's similar new questions on tap: the only AI cost in the retry loop. */
export function MakeTwinsButton({
  count,
  refreshAfter = true,
}: {
  count: number;
  /** Off while a block is open: a refresh would rebuild it and drop the answers in progress. */
  refreshAfter?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function make() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const response = await fetch("/api/review/twins", { method: "POST" });
      const json = (await response.json().catch(() => null)) as
        | { ok: true; made: number; skipped: number }
        | { ok: false; error: string }
        | null;
      if (!json?.ok) {
        setError(json?.error ?? "비슷한 문제를 만들지 못했어요. 잠시 후 다시 해 주세요.");
        return;
      }
      if (json.made === 0)
        setNote("자료에서 확인되는 비슷한 문제를 만들지 못했어요. 잠시 후 다시 해 주세요.");
      else if (json.skipped > 0)
        setNote(
          `${json.made}문제를 만들었어요. 남은 ${json.skipped}문제는 다시 눌러 만들어 주세요.`,
        );
      if (refreshAfter) router.refresh();
      else if (json.made > 0 && json.skipped === 0)
        setNote(`${json.made}문제를 만들었어요. 지금 묶음을 마친 뒤 이어서 풀 수 있어요.`);
    } catch (cause) {
      setError(clientErrorMessage(cause, "연결을 확인하고 다시 눌러 주세요."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={make}
        disabled={busy}
        aria-busy={busy}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-action px-5 text-sm wght-620 text-on-action hover:opacity-90 disabled:opacity-60"
      >
        <Sparkles aria-hidden size={15} />
        {busy ? "비슷한 문제를 만드는 중… (30초쯤)" : `비슷한 새 문제 ${count}개 만들기`}
      </button>
      {error && (
        <p role="alert" className="text-[13px] wght-560 text-[var(--color-urgent-strong)]">
          {error}
        </p>
      )}
      {note && (
        <p role="status" className="text-[13px] text-fg-muted">
          {note}
        </p>
      )}
    </div>
  );
}
