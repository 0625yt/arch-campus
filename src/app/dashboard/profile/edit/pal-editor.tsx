"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { AppleShell } from "@/components/apple-shell";
import { PalPicture } from "@/components/pal/pal-picture";
import { PalStage } from "@/components/pal/pal-stage";
import { archButton } from "@/lib/course-arch";
import {
  DEFAULT_PAL,
  PAL_DAYS,
  PAL_FACE_PICKS,
  PAL_FACES,
  PAL_SAVED_EVENT,
  PAL_TONE_KEYS,
  PAL_TONES,
  type Pal,
  type PalFace,
} from "@/lib/pal";
import { cn } from "@/lib/utils";
import { PalWash } from "../pal-wash";
import styles from "../profile.module.css";

/** How long each part of the sample day stays when the change is turned on. */
const SAMPLE_STEP_MS = 1700;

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
      () => setStep(step + 1 < PAL_DAYS.length ? step + 1 : null),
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
      const at = (PAL_FACE_PICKS as PalFace[]).indexOf(current.face);
      return { ...current, face: PAL_FACE_PICKS[(at + 1) % PAL_FACE_PICKS.length] };
    });
  }, []);

  async function save() {
    if (preview) {
      router.push(`/dev/profile-preview?tone=${pal.tone}&face=${pal.face}&auto=${pal.auto}`);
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

  const sample = step === null ? null : PAL_DAYS[step];
  return (
    <>
      <PalWash tone={pal.tone} />
      <AppleShell width="default">
        <div className={styles.editor}>
          <div className={styles.editorTop}>
            <Link
              href={preview ? "/dev/profile-preview" : "/dashboard/profile"}
              className={styles.round}
              aria-label="닫기"
            >
              <ChevronLeft size={22} aria-hidden />
            </Link>
            <button
              type="button"
              className={cn(styles.round, styles.save)}
              style={archButton("blue") as CSSProperties}
              disabled={saving}
              onClick={save}
            >
              {saving ? "저장 중" : "저장"}
            </button>
          </div>

          <div ref={stage} className={styles.editorStage}>
            <PalStage
              tone={pal.tone}
              face={sample?.face ?? pal.face}
              label={`${name}의`}
              onMelt={next}
              className={styles.editorPal}
            />
            <p className={styles.tag} aria-live="polite">
              {sample?.when ?? PAL_FACES[pal.face]}
            </p>
          </div>

          <div className={styles.sheet}>
            <fieldset className={styles.group}>
              <legend className="sr-only">색</legend>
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
              <legend className="sr-only">표정</legend>
              <div className={styles.faces}>
                {PAL_FACE_PICKS.map((face) => (
                  <button
                    key={face}
                    type="button"
                    className={styles.face}
                    aria-pressed={pal.face === face}
                    onClick={() => set({ face })}
                  >
                    <PalPicture tone={pal.tone} face={face} small className={styles.facePic} />
                    {PAL_FACES[face]}
                  </button>
                ))}
              </div>
            </fieldset>

            <button
              type="button"
              role="switch"
              className={styles.toggle}
              aria-checked={pal.auto}
              onClick={() => {
                const auto = !pal.auto;
                set({ auto });
                // Turning it on runs through a day, so it shows what it does.
                if (!auto) return;
                setStep(0);
                stage.current?.scrollIntoView({ block: "nearest" });
              }}
            >
              <span>
                <b>내 하루 따라 표정 바꾸기</b>
                <small>시험 전엔 불끈, 쉬는 날엔 꾸벅해요.</small>
              </span>
              <span className={styles.switch} aria-hidden />
            </button>

            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
            <button type="button" className={styles.reset} onClick={() => set(DEFAULT_PAL)}>
              처음대로
            </button>
          </div>
        </div>
      </AppleShell>
    </>
  );
}
