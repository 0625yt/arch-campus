"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import s from "@/components/auth-shell.module.css";
import { CONSENT_VERSION } from "@/lib/legal";

const ITEMS = [
  { key: "terms", label: "[필수] 이용약관에 동의해요", href: "/terms" },
  { key: "privacy", label: "[필수] 개인정보 수집·이용과 국외 이전에 동의해요", href: "/privacy" },
  { key: "age14", label: "[필수] 만 14세 이상이에요", href: null },
] as const;

type Key = (typeof ITEMS)[number]["key"];

export function ConsentForm({ userId, next = "/dashboard" }: { userId: string; next?: string }) {
  const router = useRouter();
  const [checked, setChecked] = useState<Record<Key, boolean>>({
    terms: false,
    privacy: false,
    age14: false,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const all = ITEMS.every((i) => checked[i.key]);

  async function submit() {
    if (!all || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/consent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          version: CONSENT_VERSION,
          terms: true,
          privacy: true,
          age14: true,
          expectedUserId: userId,
        }),
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !body?.ok) {
        setError(body?.error ?? "동의 기록을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.");
        setSaving(false);
        return;
      }
      router.replace(next);
      router.refresh();
    } catch {
      setError("연결이 끊겼어요. 잠시 후 다시 시도해 주세요.");
      setSaving(false);
    }
  }

  return (
    <div className="mt-7">
      <div className={`${s.agree} rounded-[20px] bg-group px-4 py-1 wght-620`}>
        <label>
          <input
            type="checkbox"
            checked={all}
            onChange={(e) =>
              setChecked({
                terms: e.target.checked,
                privacy: e.target.checked,
                age14: e.target.checked,
              })
            }
          />
          모두 동의해요
        </label>
      </div>
      <ul className="mt-3 space-y-1">
        {ITEMS.map((item) => (
          <li key={item.key} className={`${s.agree} px-4`}>
            <label>
              <input
                type="checkbox"
                checked={checked[item.key]}
                onChange={(e) => setChecked((c) => ({ ...c, [item.key]: e.target.checked }))}
              />
              {item.label}
            </label>
            {item.href ? (
              <a href={item.href} target="_blank" rel="noreferrer">
                보기
              </a>
            ) : null}
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className={s.error}>
          {error}
        </p>
      ) : null}
      <button
        type="button"
        onClick={submit}
        disabled={!all || saving}
        className={`${s.submit} mt-5`}
      >
        {saving ? "저장하는 중…" : "동의하고 시작하기"}
      </button>
    </div>
  );
}
