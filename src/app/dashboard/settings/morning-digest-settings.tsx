"use client";

import { useEffect, useState } from "react";
import styles from "@/components/plain.module.css";
import { clientErrorMessage } from "@/lib/client-error";

const HOURS = [6, 7, 8, 9, 10, 11];

type Loaded = { available: boolean; enabled: boolean; hour: number };

/** Morning one-line push: today's review count and near deadlines, once a day. */
export function MorningDigestSettings() {
  const [value, setValue] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/push/digest", { cache: "no-store" })
      .then((response) => response.json())
      .then((result) => {
        if (!alive) return;
        if (!result.ok) throw new Error(result.error);
        setValue({ available: result.available, enabled: result.enabled, hour: result.hour });
      })
      .catch(() => alive && setError("아침 알림 설정을 불러오지 못했어요."));
    return () => {
      alive = false;
    };
  }, []);

  async function save(next: { enabled: boolean; hour: number }) {
    if (busy || !value) return;
    const previous = value;
    setBusy(true);
    setError(null);
    setValue({ ...value, ...next });
    try {
      const response = await fetch("/api/push/digest", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error ?? "저장하지 못했어요.");
    } catch (e) {
      setValue(previous);
      setError(clientErrorMessage(e, "저장하지 못했어요."));
    } finally {
      setBusy(false);
    }
  }

  if (!value && !error) return null;
  return (
    <div className="mt-6">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className={styles.name}>아침 한 줄 알림</h3>
          <p className={styles.sub}>
            {value?.available === false
              ? "아침 알림을 준비 중이에요. 준비가 끝나면 여기에서 켤 수 있어요"
              : "오늘 복습할 문제 수와 이틀 안의 마감을 하루 한 번 알려 드려요"}
          </p>
        </div>
        {value?.available && (
          <button
            type="button"
            role="switch"
            aria-checked={value.enabled}
            aria-label="아침 한 줄 알림"
            disabled={busy}
            onClick={() => save({ enabled: !value.enabled, hour: value.hour })}
            className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors disabled:opacity-50 ${
              value.enabled ? "bg-[#2f63f0]" : "bg-fg/15"
            }`}
          >
            <span
              className={`absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/0.18)] transition-transform ${
                value.enabled ? "translate-x-5" : ""
              }`}
            />
          </button>
        )}
      </div>
      {value?.available && value.enabled && (
        <label className="mt-3 flex min-h-11 items-center gap-3 text-[16px] text-fg">
          받을 시각
          <select
            value={value.hour}
            disabled={busy}
            onChange={(event) => save({ enabled: true, hour: Number(event.target.value) })}
            className="min-h-12 rounded-[17px] bg-group px-4 text-[16px]"
          >
            {HOURS.map((hour) => (
              <option key={hour} value={hour}>
                오전 {hour}시
              </option>
            ))}
          </select>
        </label>
      )}
      {value?.available && value.enabled && (
        <p className={styles.note}>
          복습도 마감도 없는 날은 보내지 않아요. 잠금 화면에는 개수만 보여요
        </p>
      )}
      {error && (
        <p role="alert" className={styles.alert}>
          {error}
        </p>
      )}
    </div>
  );
}
