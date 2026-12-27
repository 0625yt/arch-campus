"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import plain from "@/components/plain.module.css";
import form from "@/components/tool-form.module.css";
import { studentMessage } from "@/lib/student-error";
import { getBrowserSupabase } from "@/lib/supabase/client";

/**
 * TOTP MFA enroll·verify·unenroll — Supabase Auth 내장 API 활용.
 *
 * 흐름:
 *   1. enroll() → factorId + QR(svg)·secret 반환
 *   2. 사용자가 1Password/Authy/Google Authenticator 등록
 *   3. challenge(factorId) → challengeId
 *   4. verify(challengeId, code 6자리) → assurance level aal2로 승격
 *   5. unenroll(factorId)로 해제
 *
 * 보안:
 *   - 1차 로그인은 여전히 매직링크. MFA는 2nd factor (선택).
 *   - 등록은 선택이며, 등록한 계정은 서버와 로그인 경로에서 AAL2를 요구한다.
 */
export function MfaSection({ className }: { className?: string }) {
  const supabase = getBrowserSupabase();
  const [status, setStatus] = useState<
    "loading" | "unknown" | "off" | "enrolling" | "on" | "verifying"
  >("loading");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmingDisable, setConfirmingDisable] = useState(false);

  // 현재 등록된 TOTP factor 조회
  const load = useCallback(async () => {
    setError(null);
    setStatus("loading");
    const { data, error } = await supabase.auth.mfa
      .listFactors()
      .catch((cause: unknown) => ({ data: null, error: cause }));
    if (error || !data) {
      // Not "off": telling a protected student that protection is off would be wrong.
      setError(studentMessage(error, "2단계 인증 상태를 불러오지 못했어요."));
      setStatus("unknown");
      return;
    }
    const totp = data.totp?.[0];
    if (totp && totp.status === "verified") {
      setFactorId(totp.id);
      setStatus("on");
    } else {
      setStatus("off");
    }
  }, [supabase]);
  useEffect(() => {
    void load();
  }, [load]);

  // One request at a time: a second tap would enroll or remove twice.
  const working = useRef(false);
  const [busy, setBusy] = useState(false);
  async function once(task: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      await task();
    } catch (cause) {
      setError(studentMessage(cause, "연결이 잠깐 끊겼어요. 다시 시도해 주세요."));
      setStatus((now) => (now === "verifying" ? "enrolling" : now));
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  async function startEnroll() {
    setError(null);
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp" });
    if (error) {
      setError(
        studentMessage(error, "2단계 인증을 시작하지 못했어요. 잠시 후 다시 시도해 주세요."),
      );
      return;
    }
    setFactorId(data.id);
    // SVG 안에 <script> 포함되면 거부 — Supabase가 정상 반환할 일 없지만 supply chain 가드.
    // 정상 SVG는 <svg ...><rect/></svg> 형태만 포함.
    const rawSvg = data.totp.qr_code;
    if (/<\s*script/i.test(rawSvg) || /on\w+\s*=/i.test(rawSvg)) {
      setError("QR 코드를 안전하게 불러오지 못했어요. 잠시 후 다시 시도해 주세요.");
      return;
    }
    setQrSvg(rawSvg);
    setSecret(data.totp.secret);
    setStatus("enrolling");
  }

  async function verifyCode() {
    if (!factorId) return;
    setError(null);
    setStatus("verifying");
    const ch = await supabase.auth.mfa.challenge({ factorId });
    if (ch.error) {
      setError(studentMessage(ch.error, "확인하지 못했어요. 잠시 후 다시 시도해 주세요."));
      setStatus("enrolling");
      return;
    }
    const v = await supabase.auth.mfa.verify({
      factorId,
      challengeId: ch.data.id,
      code: code.trim(),
    });
    if (v.error) {
      setError(studentMessage(v.error, "코드가 맞지 않아요. 인증 앱의 새 코드를 입력해 주세요."));
      setStatus("enrolling");
      return;
    }
    setStatus("on");
    setCode("");
    setQrSvg(null);
    setSecret(null);
  }

  async function disableMfa() {
    if (!factorId) return;
    setError(null);
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) {
      setError(studentMessage(error, "2단계 인증을 끄지 못했어요. 잠시 후 다시 시도해 주세요."));
      return;
    }
    setFactorId(null);
    setStatus("off");
    setConfirmingDisable(false);
  }

  return (
    <section className={className}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={plain.title}>2단계 인증</h2>
        <p
          className="text-[15px] wght-560"
          style={{
            color: status === "on" ? "var(--color-apple-success)" : "var(--color-apple-muted)",
          }}
        >
          {status === "on"
            ? "켜짐"
            : status === "loading"
              ? "조회 중"
              : status === "unknown"
                ? "조회 실패"
                : "꺼짐"}
        </p>
      </div>
      <p className={plain.lead}>
        1Password, Authy, Google Authenticator 같은 앱이 6자리 코드를 생성합니다. 2단계 인증을 켜면
        로그인 후 인증 코드를 확인해야 학습 자료에 접근할 수 있어요.
      </p>

      {status === "unknown" && (
        <div className="mt-6">
          <button type="button" onClick={() => void load()} className={plain.button}>
            다시 확인
          </button>
        </div>
      )}

      {status === "off" && (
        <div className="mt-6">
          <button
            type="button"
            onClick={() => void once(startEnroll)}
            disabled={busy}
            className={plain.main}
          >
            {busy ? "준비 중…" : "2단계 인증 켜기"}
          </button>
        </div>
      )}

      {(status === "enrolling" || status === "verifying") && (
        <div className="mt-6 flex flex-col gap-5">
          {qrSvg && (
            <div className="flex flex-col items-center gap-3 rounded-[24px] bg-white p-5 text-black">
              {/* biome-ignore lint/performance/noImgElement: The private QR is an in-memory SVG data URL. */}
              <img
                width={180}
                height={180}
                alt="인증 앱에 등록할 QR 코드"
                src={
                  qrSvg.startsWith("data:image/svg+xml;")
                    ? qrSvg
                    : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg)}`
                }
              />
              {secret && (
                <div className="text-center">
                  <p className="text-[13px] wght-450 text-[var(--color-apple-muted)]">
                    QR 안 되면 수동 입력 키
                  </p>
                  <code className="mt-1 block break-all text-[14px] wght-560 text-inherit">
                    {secret}
                  </code>
                </div>
              )}
            </div>
          )}
          <div>
            <label
              htmlFor="mfa-enrollment-code"
              className="block text-[13px] wght-560 text-[var(--color-apple-muted)]"
            >
              앱이 보여주는 6자리 코드
            </label>
            <input
              id="mfa-enrollment-code"
              autoComplete="one-time-code"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              placeholder="123456"
              className={`${form.field} mt-2 w-full`}
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void once(verifyCode)}
              disabled={code.length !== 6 || busy}
              className={plain.main}
            >
              {status === "verifying" ? "검증 중…" : "확인하고 활성화"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void once(async () => {
                  if (factorId) {
                    const { error } = await supabase.auth.mfa.unenroll({ factorId });
                    if (error) {
                      setError("등록 취소에 실패했어요. 다시 시도해주세요.");
                      return;
                    }
                  }
                  setFactorId(null);
                  setStatus("off");
                  setQrSvg(null);
                  setSecret(null);
                  setCode("");
                })
              }
              className={plain.button}
            >
              취소
            </button>
          </div>
        </div>
      )}

      {status === "on" && !confirmingDisable && (
        <div className="mt-6">
          <button type="button" onClick={() => setConfirmingDisable(true)} className={plain.danger}>
            MFA 해제
          </button>
        </div>
      )}

      {status === "on" && confirmingDisable && (
        <div className={`${plain.box} mt-6`}>
          <p className="text-[15px] leading-[1.55] wght-450 text-[var(--color-apple-ink)]">
            MFA를 해제하면 비밀번호 또는 Google 로그인 후 추가 코드 확인이 사라져요.
          </p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => void once(disableMfa)}
              disabled={busy}
              className={plain.confirm}
            >
              {busy ? "해제하는 중…" : "해제"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDisable(false)}
              className={plain.button}
            >
              취소
            </button>
          </div>
        </div>
      )}

      {error && <p className={`${plain.alert} mt-4`}>{error}</p>}

      <div className={plain.note}>
        인증 키를 안전한 곳에 백업해주세요. 휴대폰을 분실하면 백업한 키로 인증 앱을 복원해야 합니다.
        별도 복구 코드는 아직 제공하지 않습니다.
      </div>
    </section>
  );
}
