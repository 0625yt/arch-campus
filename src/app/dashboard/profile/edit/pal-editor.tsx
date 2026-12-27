"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type CSSProperties, useState } from "react";
import { CourseArch } from "@/components/course-arch";
import { Modal } from "@/components/modal";
import { PalFigure } from "@/components/pal-figure";
import { type ArchStage, archButton } from "@/lib/course-arch";
import {
  DEFAULT_PAL,
  isReward,
  PAL_FACES,
  PAL_HATS,
  PAL_ITEMS,
  PAL_REWARDS,
  PAL_SAVED_EVENT,
  PAL_SHAPES,
  PAL_TONES,
  type Pal,
  type PalReward,
  type PalStats,
} from "@/lib/pal";
import styles from "../profile.module.css";

type Tab = "shape" | "tone" | "face" | "hat" | "item";
const TABS: [Tab, string][] = [
  ["shape", "모양"],
  ["tone", "색"],
  ["face", "얼굴"],
  ["hat", "머리"],
  ["item", "곁에"],
];

export interface NextArch {
  name: string;
  color: string | null;
  stage: ArchStage;
  cta: string;
  href: string;
}

function rewardStep(reward: PalReward, stats: PalStats, nextArch: NextArch | null) {
  switch (reward) {
    case "phones":
      return {
        now: `지금까지 ${stats.recordings}번 녹음했어요.`,
        cta: "과목에서 녹음하기",
        href: "/dashboard/study",
      };
    case "cap":
      return nextArch
        ? {
            now: `${nextArch.name} 아치에 돌 ${4 - nextArch.stage}개가 남았어요.`,
            cta: nextArch.cta,
            href: nextArch.href,
          }
        : { now: "아직 쌓고 있는 과목이 없어요.", cta: "공부 열기", href: "/dashboard/study" };
    case "books":
      return {
        now: `지금 ${stats.reviewStreak}일째 이어서 복습했어요.`,
        cta: "복습하러 가기",
        href: "/dashboard/review",
      };
    case "coffee":
      return {
        now: `지금까지 마감 ${stats.pastDeadlines}개를 지났어요.`,
        cta: "일정 보기",
        href: "/dashboard/calendar",
      };
  }
}

export function PalEditor({
  name,
  initial,
  earned,
  stats,
  nextArch,
  preview = false,
}: {
  name: string;
  initial: Pal;
  earned: PalReward[];
  stats: PalStats;
  nextArch: NextArch | null;
  /** Login-free preview: saving only shows the result. */
  preview?: boolean;
}) {
  const router = useRouter();
  const have = new Set(earned);
  const [pal, setPal] = useState(initial);
  const [tab, setTab] = useState<Tab>("shape");
  const [why, setWhy] = useState<PalReward | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (patch: Partial<Pal>) => {
    setError(null);
    setPal((current) => ({ ...current, ...patch }));
  };

  async function save() {
    if (preview) {
      router.push("/dev/profile-preview");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/profile/pal", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(pal),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) throw new Error(result?.error ?? "저장하지 못했어요.");
      window.dispatchEvent(new CustomEvent(PAL_SAVED_EVENT, { detail: result.pal }));
      router.push("/dashboard/profile");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했어요.");
      setSaving(false);
    }
  }

  const option = (
    key: keyof Omit<Pal, "auto">,
    value: string,
    label: string,
    shown: Pal | null,
    kind?: "tone" | "face" | "hat" | "item",
  ) => {
    const locked = isReward(value) && !have.has(value);
    return (
      <li key={value}>
        <button
          type="button"
          className={styles.option}
          aria-pressed={pal[key] === value}
          data-locked={locked || undefined}
          data-kind={kind}
          onClick={() => (locked && isReward(value) ? setWhy(value) : set({ [key]: value }))}
        >
          <span className={styles.optionPic}>{shown && <PalFigure pal={shown} small />}</span>
          <span>{label}</span>
          {locked && isReward(value) && <small>{PAL_REWARDS[value].short}</small>}
        </button>
      </li>
    );
  };

  const bare = { ...pal, hat: "none", item: "none" } as Pal;
  const step = why ? rewardStep(why, stats, nextArch) : null;

  return (
    <div className={styles.editor}>
      <div className={styles.editorTop}>
        <button type="button" className={styles.quiet} onClick={() => set(DEFAULT_PAL)}>
          처음대로
        </button>
        <Link
          href={preview ? "/dev/profile-preview" : "/dashboard/profile"}
          className={styles.quiet}
        >
          닫기
        </Link>
      </div>

      <div className={styles.editorStage}>
        <PalFigure pal={pal} label={`${name}의 점토 친구`} className={styles.editorPal} />
        <p className={styles.editorName}>{name}의 점토 친구</p>
      </div>

      <div className={styles.editorPanel}>
        <fieldset className={styles.tabs} aria-label="꾸밀 곳">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={styles.chip}
              aria-pressed={tab === key}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </fieldset>

        <ul className={styles.options} data-four={tab === "tone" || tab === "face" || undefined}>
          {tab === "shape" &&
            Object.entries(PAL_SHAPES).map(([v, n]) =>
              option("shape", v, n, { ...bare, shape: v as Pal["shape"] }),
            )}
          {tab === "tone" &&
            Object.entries(PAL_TONES).map(([v, n]) =>
              option("tone", v, n, { ...bare, shape: "pebble", tone: v as Pal["tone"] }, "tone"),
            )}
          {tab === "face" &&
            Object.entries(PAL_FACES).map(([v, n]) =>
              option("face", v, n, { ...bare, face: v as Pal["face"] }, "face"),
            )}
          {tab === "hat" &&
            Object.entries(PAL_HATS).map(([v, n]) =>
              option(
                "hat",
                v,
                n,
                v === "none" ? null : { ...pal, item: "none", hat: v as Pal["hat"] },
                "hat",
              ),
            )}
          {tab === "item" &&
            Object.entries(PAL_ITEMS).map(([v, n]) =>
              option(
                "item",
                v,
                n,
                v === "none" ? null : { ...pal, hat: "none", item: v as Pal["item"] },
                "item",
              ),
            )}
        </ul>

        {tab === "face" && (
          <button
            type="button"
            className={styles.toggle}
            aria-pressed={pal.auto}
            onClick={() => set({ auto: !pal.auto })}
          >
            <span>
              <b>공부 따라 표정 바꾸기</b>
              <small>
                오늘 복습을 다 하면 웃고, 마감 전날엔 눈이 동그래지고, 새벽엔 졸려 해요.
              </small>
            </span>
            <span className={styles.switch} aria-hidden />
          </button>
        )}

        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <div className={styles.saveBar}>
          <button
            type="button"
            className={styles.stone}
            style={archButton("blue") as CSSProperties}
            disabled={saving}
            onClick={save}
          >
            {saving ? "저장하는 중" : "이대로 저장"}
          </button>
        </div>
      </div>

      <Modal open={!!why} onClose={() => setWhy(null)} title={why ? optionName(why) : ""} size="sm">
        {why && step && (
          <div className={styles.why}>
            <PalFigure
              pal={{
                ...pal,
                hat: why === "phones" || why === "cap" ? why : "none",
                item: why === "books" || why === "coffee" ? why : "none",
              }}
              className={styles.whyPal}
            />
            <p className={styles.whyHow}>{PAL_REWARDS[why].how}</p>
            <div className={styles.whyNow}>
              {why === "cap" && nextArch && (
                <CourseArch
                  name={nextArch.name}
                  color={nextArch.color}
                  stage={nextArch.stage}
                  small
                  className={styles.whyArch}
                />
              )}
              <span>{step.now}</span>
            </div>
            <Link
              href={step.href}
              className={styles.stone}
              style={archButton("blue") as CSSProperties}
            >
              {step.cta}
            </Link>
          </div>
        )}
      </Modal>
    </div>
  );
}

function optionName(reward: PalReward): string {
  return reward === "books" || reward === "coffee" ? PAL_ITEMS[reward] : PAL_HATS[reward];
}
