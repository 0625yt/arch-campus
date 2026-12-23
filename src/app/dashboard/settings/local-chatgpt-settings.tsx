"use client";

import { useCallback, useEffect, useState } from "react";
import { clientErrorMessage } from "@/lib/client-error";

type Model = { id: string; name: string; isDefault?: boolean };
type Connection =
  | { connected: false }
  | { connected: true; email?: string; plan?: string; models: Model[] };

const endpoint = "/api/dev/local-chatgpt";
const buttonClass =
  "inline-flex min-h-11 items-center rounded-lg border border-line px-3 text-sm font-medium text-fg hover:bg-surface-strong disabled:opacity-50";

export function LocalChatGptSettings({ ownerId }: { ownerId: string }) {
  const key = `arch-campus.chatgpt.model.${ownerId}`;
  const [connection, setConnection] = useState<Connection>();
  const [model, setModel] = useState("");
  const [loginUrl, setLoginUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const current = data as Connection;
      setConnection(current);
      if (!current.connected) return;
      setLoginUrl("");
      const saved = localStorage.getItem(key);
      const preferred =
        current.models.find(({ id }) => id === saved) ??
        current.models.find(({ isDefault }) => isDefault) ??
        current.models[0];
      setModel(preferred?.id ?? "");
    } catch (error) {
      setError(clientErrorMessage(error, "ChatGPT 연결을 확인하지 못했어요."));
    }
  }, [key]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!loginUrl) return;
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loginUrl, refresh]);

  async function update(action: "connect" | "cancel" | "disconnect") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (action === "connect") setLoginUrl(data.url);
      else {
        setLoginUrl("");
        if (action === "disconnect") localStorage.removeItem(key);
        await refresh();
      }
    } catch (error) {
      setError(clientErrorMessage(error, "ChatGPT 연결을 변경하지 못했어요."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="local-chatgpt-heading"
      className="elev-1 mt-5 rounded-[18px] bg-white px-6 py-7 sm:px-8"
    >
      <h2 id="local-chatgpt-heading" className="text-lg font-semibold">
        ChatGPT 연결 (로컬 개발용)
      </h2>
      <p className="mt-2 text-sm text-fg-muted">
        로컬 개발판에서 ChatGPT 계정을 연결하고 기본 모델을 선택할 수 있어요.
      </p>
      {connection?.connected ? (
        <div className="mt-5 space-y-3">
          <p role="status" className="text-sm font-medium">
            ChatGPT 연결됨{connection.email && ` · ${connection.email}`}
            {connection.plan && ` · ${connection.plan}`}
          </p>
          {connection.models.length > 0 ? (
            <label className="block max-w-sm text-sm font-medium">
              기본 모델
              <select
                className="mt-1.5 block min-h-11 w-full rounded-lg border border-line bg-white px-3"
                value={model}
                onChange={(event) => {
                  const next = event.target.value;
                  setModel(next);
                  localStorage.setItem(key, next);
                }}
              >
                {connection.models.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-sm text-fg-muted">표시할 모델이 없어요.</p>
          )}
          <p className="text-xs text-fg-muted">
            선택한 모델은 이 브라우저에 저장돼요. 요약·문제 생성에 적용하는 기능은 준비 중이에요.
          </p>
          <button
            type="button"
            className={buttonClass}
            disabled={busy}
            onClick={() => void update("disconnect")}
          >
            연결 해제
          </button>
        </div>
      ) : (
        <div className="mt-5 flex flex-wrap gap-2">
          {loginUrl ? (
            <>
              <a href={loginUrl} target="_blank" rel="noreferrer" className={buttonClass}>
                ChatGPT 로그인 열기
              </a>
              <button
                type="button"
                className={buttonClass}
                disabled={busy}
                onClick={() => void refresh()}
              >
                로그인 상태 확인
              </button>
              <button
                type="button"
                className={buttonClass}
                disabled={busy}
                onClick={() => void update("cancel")}
              >
                취소
              </button>
            </>
          ) : (
            <button
              type="button"
              className={buttonClass}
              disabled={busy || (!connection && !error)}
              onClick={() => void update("connect")}
            >
              ChatGPT 연결
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-[var(--color-urgent-strong)]">
          {error}
        </p>
      )}
    </section>
  );
}
