"use client";

import { useEffect, useState } from "react";
import styles from "@/components/plain.module.css";
import { clientErrorMessage } from "@/lib/client-error";

const MORNING_HOURS = [6, 7, 8, 9, 10, 11];
const EVENING_HOURS = [17, 18, 19, 20, 21, 22, 23];

type Loaded = {
  available: boolean;
  enabled: boolean;
  hour: number;
  reviewAvailable: boolean;
  reviewEnabled: boolean;
  reviewHour: number;
};
type Change = { enabled: boolean; hour: number } | { reviewEnabled: boolean; reviewHour: number };

/** Morning one-line push and the evening review nudge, each at most once a day. */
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
        setValue({
          available: result.available,
          enabled: result.enabled,
          hour: result.hour,
          reviewAvailable: result.reviewAvailable === true,
          reviewEnabled: result.reviewEnabled === true,
          reviewHour: result.reviewHour ?? 21,
        });
      })
      .catch(() => alive && setError("알림 설정을 불러오지 못했어요."));
    return () => {
      alive = false;
    };
  }, []);

  async function save(next: Change) {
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
      <Setting
        name="아침 한 줄 알림"
        sub={
          value?.available === false
            ? "아침 알림을 준비 중이에요. 준비가 끝나면 여기에서 켤 수 있어요"
            : "오늘 복습할 문제 수와 이틀 안의 마감을 하루 한 번 알려 드려요"
        }
        available={value?.available === true}
        enabled={value?.enabled === true}
        hour={value?.hour ?? 8}
        hours={MORNING_HOURS}
        busy={busy}
        note="복습도 마감도 없는 날은 보내지 않아요. 잠금 화면에는 개수만 보여요"
        onChange={(enabled, hour) => save({ enabled, hour })}
      />
      {value?.available && value.reviewAvailable && (
        <div className="mt-6">
          <Setting
            name="저녁 복습 알림"
            sub="오늘 복습이 남아 있을 때만 저녁에 한 번 알려 드려요"
            available
            enabled={value.reviewEnabled}
            hour={value.reviewHour}
            hours={EVENING_HOURS}
            busy={busy}
            note="복습을 다 끝낸 날은 보내지 않아요. 잠금 화면에는 남은 문제 수만 보여요"
            onChange={(reviewEnabled, reviewHour) => save({ reviewEnabled, reviewHour })}
          />
        </div>
      )}
      {error && (
        <p role="alert" className={styles.alert}>
          {error}
        </p>
      )}
    </div>
  );
}

function hourLabel(hour: number): string {
  return hour < 12 ? `오전 ${hour}시` : `오후 ${hour === 12 ? 12 : hour - 12}시`;
}

function Setting({
  name,
  sub,
  available,
  enabled,
  hour,
  hours,
  busy,
  note,
  onChange,
}: {
  name: string;
  sub: string;
  available: boolean;
  enabled: boolean;
  hour: number;
  hours: number[];
  busy: boolean;
  note: string;
  onChange: (enabled: boolean, hour: number) => void;
}) {
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className={styles.name}>{name}</h3>
          <p className={styles.sub}>{sub}</p>
        </div>
        {available && (
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label={name}
            disabled={busy}
            onClick={() => onChange(!enabled, hour)}
            className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors disabled:opacity-50 ${
              enabled ? "bg-action" : "bg-fg/15"
            }`}
          >
            <span
              className={`absolute top-[2px] left-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/0.18)] transition-transform ${
                enabled ? "translate-x-5" : ""
              }`}
            />
          </button>
        )}
      </div>
      {available && enabled && (
        <>
          <label className="mt-3 flex min-h-11 items-center gap-3 text-[16px] text-fg">
            받을 시각
            <select
              value={hour}
              disabled={busy}
              onChange={(event) => onChange(true, Number(event.target.value))}
              className="min-h-12 rounded-[17px] bg-group px-4 text-[16px]"
            >
              {hours.map((value) => (
                <option key={value} value={value}>
                  {hourLabel(value)}
                </option>
              ))}
            </select>
          </label>
          <p className={styles.note}>{note}</p>
        </>
      )}
    </>
  );
}
