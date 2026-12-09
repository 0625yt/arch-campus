"use client";

import { Laptop } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  DESKTOP_DOWNLOAD_URL,
  DESKTOP_MATERIAL_LIMIT,
  type DesktopAiStatus,
  type DesktopBridge,
  type DesktopStudyTask,
  getDesktopBridge,
} from "@/lib/desktop-bridge";
import { splitDesktopQuizAnswers } from "@/lib/desktop-quiz-answers";

type View =
  | { kind: "loading" }
  | { kind: "browser" }
  | { kind: "ready"; bridge: DesktopBridge; status: DesktopAiStatus };

const TASKS: { id: DesktopStudyTask; label: string }[] = [
  { id: "summarize", label: "요약하기" },
  { id: "ask", label: "질문하기" },
  { id: "quiz", label: "문제 만들기" },
];

const LOGIN_WAIT_MS = 5 * 60_000;
const UNREACHABLE = "설치형 앱과 연결하지 못했어요. 앱을 다시 열어 주세요";

const pill =
  "inline-flex min-h-10 shrink-0 items-center rounded-full px-4 text-[13px] wght-620 disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${pill} bg-accent text-on-accent hover:opacity-90`;
const secondary = `${pill} border border-line text-[var(--color-apple-ink)] hover:bg-surface-strong`;

/**
 * 설정 > 내 PC의 AI. 설치형 앱에서만 켜진다.
 * 학생이 자기 PC의 공식 Claude Code에 로그인해 두면, 그 계정 한도로 요약·질문·문제를 만든다.
 * 우리 서버는 이 호출에 관여하지 않는다 (desktop/src/claude-runner.cjs).
 */
export function DesktopAi() {
  const [view, setView] = useState<View>({ kind: "loading" });
  const [error, setError] = useState("");
  const [waitingLogin, setWaitingLogin] = useState(false);
  const latest = useRef(0);
  const checking = useRef(false);

  const refresh = useCallback(async () => {
    const bridge = getDesktopBridge();
    if (!bridge) {
      setView({ kind: "browser" });
      return;
    }
    if (checking.current) return;
    checking.current = true;
    const request = ++latest.current;
    try {
      const result = await bridge.ai.status();
      if (request !== latest.current) return;
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setError("");
      setView({ kind: "ready", bridge, status: result.data });
      if (result.data.installed && result.data.loggedIn) setWaitingLogin(false);
    } catch {
      if (request === latest.current) setError(UNREACHABLE);
    } finally {
      checking.current = false;
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Sign-in finishes in the browser; check again when the student comes back.
  useEffect(() => {
    if (!waitingLogin) return;
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    const timer = window.setInterval(onFocus, 4000);
    // Stop waiting after five minutes so the button can be pressed again.
    const giveUp = window.setTimeout(() => setWaitingLogin(false), LOGIN_WAIT_MS);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.clearInterval(timer);
      window.clearTimeout(giveUp);
    };
  }, [waitingLogin, refresh]);

  async function login(bridge: DesktopBridge) {
    setError("");
    try {
      const result = await bridge.ai.login();
      if (!result.ok) setError(result.message);
      else setWaitingLogin(true);
    } catch {
      setError(UNREACHABLE);
    }
  }

  return (
    <section aria-labelledby="desktop-ai-heading" className="mt-5 fade-up fade-up-2">
      <div className="glass-card overflow-hidden rounded-[18px] px-6 py-7 sm:px-8 sm:py-8">
        <div className="flex min-w-0 items-start gap-3.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#edf4ff] text-[var(--color-apple-action)]">
            <Laptop aria-hidden size={19} strokeWidth={1.8} />
          </span>
          <div className="min-w-0">
            <h2
              id="desktop-ai-heading"
              className="text-[19px] wght-650 text-[var(--color-apple-ink)]"
            >
              내 PC의 AI
            </h2>
            <p className="mt-1.5 text-[12.5px] leading-[1.55] wght-450 text-[var(--color-apple-muted)]">
              설치형 앱에서 내 Claude 요금제로 요약·질문·문제 만들기를 해요. API 키는 필요 없어요
            </p>
          </div>
        </div>

        <div className="mt-6 border-t border-[var(--color-line)] pt-5">
          {view.kind === "loading" && !error && (
            <p className="text-[13px] text-[var(--color-apple-muted)]">확인하는 중…</p>
          )}

          {view.kind === "browser" && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-[12rem] flex-1 text-[13px] leading-[1.55] text-[var(--color-apple-muted)]">
                Windows·Mac용 arch-campus 앱을 설치하면 이 자리에서 바로 쓸 수 있어요
              </p>
              {DESKTOP_DOWNLOAD_URL ? (
                <a href={DESKTOP_DOWNLOAD_URL} className={primary}>
                  앱 받기
                </a>
              ) : (
                <button type="button" disabled className={secondary}>
                  설치 파일 준비 중
                </button>
              )}
            </div>
          )}

          {view.kind === "ready" && !view.status.installed && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-[12rem] flex-1 text-[13px] leading-[1.55] text-[var(--color-apple-muted)]">
                이 PC에 Claude Code가 없어요. 설치한 뒤 다시 확인해 주세요
              </p>
              <button
                type="button"
                className={secondary}
                onClick={() => void view.bridge.ai.openInstallGuide()}
              >
                설치 안내 열기
              </button>
              <button type="button" className={primary} onClick={() => void refresh()}>
                다시 확인
              </button>
            </div>
          )}

          {view.kind === "ready" && view.status.installed && !view.status.loggedIn && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-[12rem] flex-1 text-[13px] leading-[1.55] text-[var(--color-apple-muted)]">
                {waitingLogin
                  ? "브라우저에서 Claude 로그인을 마치면 자동으로 연결돼요"
                  : "Claude 계정으로 한 번만 로그인하면 연결돼요. 로그인은 Anthropic 화면에서 진행돼요"}
              </p>
              <button
                type="button"
                className={primary}
                disabled={waitingLogin}
                onClick={() => void login(view.bridge)}
              >
                {waitingLogin ? "로그인 기다리는 중" : "Claude로 로그인"}
              </button>
            </div>
          )}

          {view.kind === "ready" && view.status.installed && view.status.loggedIn && (
            <StudyBox bridge={view.bridge} onLoginRequired={() => void refresh()} />
          )}

          {error && (
            <p role="alert" className="mt-3 text-[13px] text-[var(--color-urgent-strong)]">
              {error}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function StudyBox({
  bridge,
  onLoginRequired,
}: {
  bridge: DesktopBridge;
  onLoginRequired: () => void;
}) {
  const [material, setMaterial] = useState("");
  const [question, setQuestion] = useState("");
  const [running, setRunning] = useState<DesktopStudyTask | null>(null);
  const [answer, setAnswer] = useState<{ task: DesktopStudyTask; text: string } | null>(null);
  const [error, setError] = useState("");

  async function run(task: DesktopStudyTask) {
    setRunning(task);
    setError("");
    setAnswer(null);
    try {
      const result = await bridge.ai.run({ task, material, question });
      if (result.ok) {
        setAnswer({ task, text: result.data.text });
        return;
      }
      if (result.code !== "cancelled") setError(result.message);
      if (result.code === "login_required") onLoginRequired();
    } catch {
      setError(UNREACHABLE);
    } finally {
      setRunning(null);
    }
  }

  return (
    <div>
      <p role="status" className="text-[13px] wght-620 text-[var(--color-apple-ink)]">
        Claude 연결됨
        <span className="ml-1.5 wght-450 text-[var(--color-apple-muted)]">
          사용량은 내 Claude 요금제에서 차감돼요
        </span>
      </p>

      <label className="mt-4 block text-[12.5px] wght-560 text-[var(--color-apple-ink)]">
        공부할 자료
        <textarea
          value={material}
          onChange={(event) => setMaterial(event.target.value)}
          maxLength={DESKTOP_MATERIAL_LIMIT}
          rows={6}
          placeholder="강의자료 내용을 붙여 넣어요"
          className="mt-1.5 block w-full resize-y rounded-[12px] border border-line bg-transparent px-3 py-2.5 text-[13.5px] leading-[1.6] wght-450"
        />
      </label>
      <label className="mt-3 block text-[12.5px] wght-560 text-[var(--color-apple-ink)]">
        궁금한 점{" "}
        <span className="wght-450 text-[var(--color-apple-muted)]">질문하기에만 써요</span>
        <input
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={2000}
          className="mt-1.5 block min-h-11 w-full rounded-[12px] border border-line bg-transparent px-3 text-[13.5px] wght-450"
        />
      </label>

      <div className="mt-4 flex flex-wrap gap-2">
        {TASKS.map((task) => (
          <button
            key={task.id}
            type="button"
            className={task.id === "summarize" ? primary : secondary}
            disabled={
              running !== null || !material.trim() || (task.id === "ask" && !question.trim())
            }
            onClick={() => void run(task.id)}
          >
            {running === task.id ? "만드는 중…" : task.label}
          </button>
        ))}
        {running && (
          <button type="button" className={secondary} onClick={() => void bridge.ai.cancel()}>
            취소
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 text-[13px] text-[var(--color-urgent-strong)]">
          {error}
        </p>
      )}
      {answer && <StudyAnswer task={answer.task} text={answer.text} />}
    </div>
  );
}

const answerBox =
  "mt-4 whitespace-pre-wrap rounded-[12px] bg-[var(--color-apple-pearl)] px-4 py-3.5 text-[13.5px] leading-[1.7] wght-450 text-[var(--color-apple-ink)]";

/** Quiz answers stay folded until the student has tried the questions. */
function StudyAnswer({ task, text }: { task: DesktopStudyTask; text: string }) {
  const split = task === "quiz" ? splitDesktopQuizAnswers(text) : null;
  if (!split) return <div className={answerBox}>{text}</div>;
  return (
    <div className={answerBox}>
      {split.questions}
      <details className="mt-4 border-t border-[var(--color-line)] pt-3">
        <summary className="inline-flex min-h-10 cursor-pointer items-center text-[13px] wght-620 text-[var(--color-apple-action)]">
          정답과 해설 보기
        </summary>
        <div className="mt-2">{split.answers}</div>
      </details>
    </div>
  );
}
