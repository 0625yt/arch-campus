"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CONSENT_VERSION } from "@/lib/legal";

const ITEMS = [
  { key: "terms", label: "[필수] 이용약관에 동의해요", href: "/terms" },
  { key: "privacy", label: "[필수] 개인정보 수집·이용과 국외 이전에 동의해요", href: "/privacy" },
  { key: "age14", label: "[필수] 만 14세 이상이에요", href: null },
] as const;

type Key = (typeof ITEMS)[number]["key"];

export function ConsentForm({ userId }: { userId: string }) {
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
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setError("연결이 끊겼어요. 잠시 후 다시 시도해 주세요.");
      setSaving(false);
    }
  }

  return (
    <div className="mt-10 rounded-[20px] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
      <label className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-[var(--color-apple-hairline-soft)] pb-4 text-[15px] wght-620 text-[var(--color-apple-ink)]">
        <input
          type="checkbox"
          className="size-5 accent-[var(--color-apple-action)]"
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
      <ul className="mt-3 space-y-1">
        {ITEMS.map((item) => (
          <li key={item.key} className="flex items-center justify-between gap-3">
            <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 text-[14px] wght-450 text-[var(--color-apple-ink)]">
              <input
                type="checkbox"
                className="size-5 accent-[var(--color-apple-action)]"
                checked={checked[item.key]}
                onChange={(e) => setChecked((c) => ({ ...c, [item.key]: e.target.checked }))}
              />
              {item.label}
            </label>
            {item.href ? (
              <a
                href={item.href}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 text-[13px] wght-560 text-[var(--color-apple-action)] underline-offset-2 hover:underline"
              >
                보기
              </a>
            ) : null}
          </li>
        ))}
      </ul>
      {error ? (
        <p
          role="alert"
          className="mt-3 text-[13px] wght-450 text-[var(--color-apple-danger,#d70015)]"
        >
          {error}
        </p>
      ) : null}
      <button
        type="button"
        onClick={submit}
        disabled={!all || saving}
        className="mt-5 h-12 w-full rounded-full bg-[var(--color-apple-action)] text-[15px] wght-620 text-white transition-opacity disabled:opacity-40"
      >
        {saving ? "저장하는 중…" : "동의하고 시작하기"}
      </button>
    </div>
  );
}
