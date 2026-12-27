"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { PalEyes, PalPicture } from "@/components/pal/pal-picture";
import { PalStage } from "@/components/pal/pal-stage";
import { archButton } from "@/lib/course-arch";
import {
  DEFAULT_PAL,
  PAL_FACE_KEYS,
  PAL_FACES,
  PAL_FORM_KEYS,
  PAL_FORMS,
  PAL_SAVED_EVENT,
  PAL_TONE_KEYS,
  PAL_TONES,
  type Pal,
  type PalForm,
} from "@/lib/pal";
import styles from "../profile.module.css";

/** A made-up day, so a student sees what turning the change on does. */
const SAMPLE_DAY: PalForm[] = ["phones", "toast", "coffee", "clock", "flame", "star"];
const SAMPLE_STEP_MS = 2400;

export function PalEditor({
  name,
  initial,
  preview = false,
}: {
  name: string;
  initial: Pal;
  /** Login-free preview: saving only shows the result. */
  preview?: boolean;
}) {
  const router = useRouter();
  const [pal, setPal] = useState(initial);
  /** Which step of the sample day is showing, if any. */
  const [step, setStep] = useState<number | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (step === null) return;
    const timer = setTimeout(
      () => setStep(step + 1 < SAMPLE_DAY.length ? step + 1 : null),
      SAMPLE_STEP_MS,
    );
    return () => clearTimeout(timer);
  }, [step]);

  const set = (patch: Partial<Pal>) => {
    setError(null);
    setStep(null);
    setPal((current) => ({ ...current, ...patch }));
  };
  const next = useCallback(() => {
    setStep(null);
    setPal((current) => {
      const at = PAL_FORM_KEYS.indexOf(current.form);
      return { ...current, form: PAL_FORM_KEYS[(at + 1) % PAL_FORM_KEYS.length] };
    });
  }, []);

  async function save() {
    if (preview) {
      router.push(
        `/dev/profile-preview?form=${pal.form}&tone=${pal.tone}${pal.face ? `&face=${pal.face}` : ""}`,
      );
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
      if (!response.ok || !result?.ok) {
        setError(result?.error ?? "저장하지 못했어요. 잠시 뒤에 다시 해 주세요.");
        setSaving(false);
        return;
      }
      window.dispatchEvent(new Event(PAL_SAVED_EVENT));
      router.push("/dashboard/profile");
      router.refresh();
    } catch {
      setError("인터넷 연결을 확인하고 다시 해 주세요.");
      setSaving(false);
    }
  }

  const shown = step === null ? pal.form : SAMPLE_DAY[step];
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

      <div ref={stage} className={styles.editorStage}>
        <PalStage
          form={shown}
          tone={pal.tone}
          face={pal.face}
          label={`${name}의 말랑이`}
          onMelt={next}
          className={styles.editorPal}
        />
        <p className={styles.editorLine} aria-live="polite">
          {step === null
            ? "콕 눌러 보세요. 오래 누르면 다른 친구로 변해요."
            : PAL_FORMS[shown].when}
        </p>
      </div>

      <div
        className={styles.editorPanel}
        style={
          {
            "--top": PAL_TONES[pal.tone].colors[0],
            "--low": PAL_TONES[pal.tone].colors[2],
          } as CSSProperties
        }
      >
        <fieldset className={styles.group}>
          <legend>색</legend>
          <div className={styles.tones}>
            {PAL_TONE_KEYS.map((tone) => (
              <button
                key={tone}
                type="button"
                className={styles.tone}
                aria-label={PAL_TONES[tone].name}
                aria-pressed={pal.tone === tone}
                style={
                  {
                    "--top": PAL_TONES[tone].colors[0],
                    "--mid": PAL_TONES[tone].colors[1],
                    "--low": PAL_TONES[tone].colors[2],
                  } as CSSProperties
                }
                onClick={() => set({ tone })}
              />
            ))}
          </div>
        </fieldset>

        <fieldset className={styles.group}>
          <legend>표정</legend>
          <div className={styles.faces}>
            <button
              type="button"
              className={styles.face}
              aria-pressed={pal.face === null}
              onClick={() => set({ face: null })}
            >
              <PalEyes face={PAL_FORMS[pal.form].face} className={styles.eyes} />
              알아서
            </button>
            {PAL_FACE_KEYS.map((face) => (
              <button
                key={face}
                type="button"
                className={styles.face}
                aria-pressed={pal.face === face}
                onClick={() => set({ face })}
              >
                <PalEyes face={face} className={styles.eyes} />
                {PAL_FACES[face]}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className={styles.group}>
          <legend>평소 모습</legend>
          <div className={styles.forms}>
            {PAL_FORM_KEYS.map((form) => (
              <button
                key={form}
                type="button"
                className={styles.form}
                aria-pressed={pal.form === form}
                onClick={() => set({ form })}
              >
                <PalPicture
                  form={form}
                  tone={pal.tone}
                  face={pal.face}
                  small
                  className={styles.formPic}
                />
                {PAL_FORMS[form].name}
              </button>
            ))}
          </div>
        </fieldset>

        <button
          type="button"
          role="switch"
          className={styles.toggle}
          aria-checked={pal.auto}
          onClick={() => set({ auto: !pal.auto })}
        >
          <span>
            <b>내 하루 따라 변신하기</b>
            <small>강의 중엔 헤드폰, 마감 전날엔 알람시계처럼 스스로 변해요.</small>
          </span>
          <span className={styles.switch} aria-hidden />
        </button>
        {pal.auto && (
          <button
            type="button"
            className={styles.quiet}
            onClick={() => {
              setStep(step === null ? 0 : null);
              // On a phone the pal is a screen above this button.
              stage.current?.scrollIntoView({ block: "center" });
            }}
          >
            {step === null ? "하루 동안 어떻게 변하는지 보기" : "그만 보기"}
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
    </div>
  );
}
