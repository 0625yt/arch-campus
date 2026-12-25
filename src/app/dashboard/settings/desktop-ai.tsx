"use client";

import { Laptop } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  DESKTOP_MATERIAL_LIMIT,
  type DesktopAiProvider,
  type DesktopAiStatus,
  type DesktopBridge,
  type DesktopStudyTask,
  desktopProviders,
  getDesktopBridge,
} from "@/lib/desktop-bridge";
import { splitDesktopQuizAnswers } from "@/lib/desktop-quiz-answers";

type View =
  | { kind: "loading" }
  | { kind: "browser" }
  | { kind: "ready"; bridge: DesktopBridge; status: DesktopAiStatus };

/**
 * GPT runs the student's own Codex CLI with their ChatGPT sign-in. OpenAI has not
 * yet said in writing that a commercial app may do this, so it can be hidden here
 * in one line without a new desktop release.
 */
const CODEX_VISIBLE = true;

/** Gemini runs on the student's own AI Studio API key (owner's choice, 2026-12-11). */
const GEMINI_VISIBLE = true;

const PROVIDERS: Record<
  DesktopAiProvider,
  {
    label: string;
    program: string;
    account: string;
    plan: string;
    loginHint: string;
    loginButton: string;
    waitHint: string;
  }
> = {
  claude: {
    label: "Claude",
    program: "Claude Code",
    account: "Claude",
    plan: "내 Claude 요금제",
    loginHint: "Claude 계정으로 한 번만 로그인하면 연결돼요. 로그인은 Anthropic 화면에서 진행돼요",
    loginButton: "Claude로 로그인",
    waitHint: "브라우저에서 Claude 로그인을 마치면 자동으로 연결돼요",
  },
  codex: {
    label: "ChatGPT",
    program: "Codex",
    account: "ChatGPT",
    plan: "내 ChatGPT 요금제",
    loginHint: "ChatGPT 계정으로 한 번만 로그인하면 연결돼요. 로그인은 OpenAI 화면에서 진행돼요",
    loginButton: "ChatGPT로 로그인",
    waitHint: "브라우저에서 ChatGPT 로그인을 마치면 자동으로 연결돼요",
  },
  gemini: {
    label: "Gemini",
    program: "Gemini",
    account: "Gemini",
    plan: "내 Gemini API 키",
    loginHint: "",
    loginButton: "",
    waitHint: "",
  },
};

/**
 * Who pays for a run, from the CLI's own sign-in report. Only a subscription login
 * ("claude.ai", "chatgpt") is billed to the student's plan; an environment API key is
 * billed per use. Anything else (OAuth token, Console profile, Bedrock, a settings
 * apiKeyHelper that our runs ignore) can be either, so we do not claim one.
 */
export function billingSource(
  provider: DesktopAiProvider,
  authMethod: string,
  apiKeySource?: string,
): string {
  if (provider === "gemini") return PROVIDERS.gemini.plan;
  if (authMethod === (provider === "claude" ? "claude.ai" : "chatgpt")) {
    return PROVIDERS[provider].plan;
  }
  const vendor = provider === "claude" ? "Anthropic" : "OpenAI";
  const envKey = provider === "claude" ? "ANTHROPIC_API_KEY" : "OPENAI_API_KEY";
  if (authMethod === "api_key" && (!apiKeySource || apiKeySource === envKey)) {
    return `내 ${vendor} API 키(쓴 만큼 요금)`;
  }
  return `내 ${PROVIDERS[provider].account} 계정(요금제 또는 API 사용료)`;
}

const PROVIDER_KEY = "arch.desktop-ai.provider";

function savedProvider(offered: DesktopAiProvider[]): DesktopAiProvider {
  try {
    const saved = window.localStorage.getItem(PROVIDER_KEY);
    const match = offered.find((name) => name === saved);
    if (match) return match;
  } catch {
    // Storage blocked: fall through to the default.
  }
  return offered[0] ?? "claude";
}

const TASKS: { id: DesktopStudyTask; label: string }[] = [
  { id: "summarize", label: "요약하기" },
  { id: "ask", label: "질문하기" },
  { id: "quiz", label: "문제 만들기" },
];

const LOGIN_WAIT_MS = 5 * 60_000;
const UNREACHABLE = "설치형 앱과 연결하지 못했어요. 앱을 다시 열어 주세요";

const pill =
  "inline-flex min-h-10 shrink-0 items-center rounded-full px-4 text-[13px] wght-620 disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${pill} bg-action text-on-action hover:opacity-90`;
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
  const [offered, setOffered] = useState<DesktopAiProvider[]>(["claude"]);
  const [provider, setProvider] = useState<DesktopAiProvider | null>(null);
  const latest = useRef(0);
  const checking = useRef(false);

  // Pick the provider once the bridge is known: older apps offer Claude only.
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge) {
      setProvider("claude");
      return;
    }
    const list = desktopProviders(bridge).filter(
      (name) => (name !== "codex" || CODEX_VISIBLE) && (name !== "gemini" || GEMINI_VISIBLE),
    );
    setOffered(list);
    setProvider(savedProvider(list));
  }, []);

  function choose(next: DesktopAiProvider) {
    if (next === provider) return;
    try {
      window.localStorage.setItem(PROVIDER_KEY, next);
    } catch {
      // Not saved; the choice still applies now.
    }
    // A job still running for the previous AI would lose its Cancel button: stop it.
    void getDesktopBridge()
      ?.ai.cancel()
      .catch(() => {});
    latest.current++; // drop any answer still coming for the previous provider
    checking.current = false;
    setError("");
    setWaitingLogin(false);
    setView({ kind: "loading" });
    setProvider(next);
  }

  const refresh = useCallback(async () => {
    const bridge = getDesktopBridge();
    if (!bridge) {
      setView({ kind: "browser" });
      return;
    }
    if (!provider) return;
    if (checking.current) return;
    checking.current = true;
    const request = ++latest.current;
    try {
      // Older apps take no argument and answer for Claude.
      const result =
        provider === "claude" ? await bridge.ai.status() : await bridge.ai.status(provider);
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
      if (request === latest.current) checking.current = false;
    }
  }, [provider]);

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

  async function login(bridge: DesktopBridge, name: DesktopAiProvider) {
    setError("");
    try {
      const result = name === "claude" ? await bridge.ai.login() : await bridge.ai.login(name);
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
              설치형 앱에서 내 AI 계정으로 요약·질문·문제 만들기를 해요. 사용량은 내 계정에서
              차감되고 arch-campus 서버를 거치지 않아요
            </p>
          </div>
        </div>

        <div className="mt-6 border-t border-[var(--color-line)] pt-5">
          {offered.length > 1 && provider && (
            <ProviderPicker offered={offered} value={provider} onChange={choose} />
          )}

          {view.kind === "loading" && !error && (
            <p className="text-[13px] text-[var(--color-apple-muted)]">확인하는 중…</p>
          )}

          {view.kind === "browser" && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-[12rem] flex-1 text-[13px] leading-[1.55] text-[var(--color-apple-muted)]">
                Windows·Mac용 arch 앱을 설치하면 이미 쓰는 ChatGPT·Claude·Gemini를 여기서 연결할 수
                있어요
              </p>
              <Link href="/plans#install" className={primary}>
                앱 받기
              </Link>
            </div>
          )}

          {view.kind === "ready" && provider && !view.status.installed && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-[12rem] flex-1 text-[13px] leading-[1.55] text-[var(--color-apple-muted)]">
                이 PC에 {PROVIDERS[provider].program}가 없어요. 설치한 뒤 다시 확인해 주세요
              </p>
              <button
                type="button"
                className={secondary}
                onClick={() =>
                  void (provider === "claude"
                    ? view.bridge.ai.openInstallGuide()
                    : view.bridge.ai.openInstallGuide(provider))
                }
              >
                설치 안내 열기
              </button>
              <button type="button" className={primary} onClick={() => void refresh()}>
                다시 확인
              </button>
            </div>
          )}

          {view.kind === "ready" &&
            provider === "gemini" &&
            view.status.installed &&
            !view.status.loggedIn && (
              <GeminiKeyForm bridge={view.bridge} onSaved={() => void refresh()} />
            )}

          {view.kind === "ready" &&
            provider &&
            provider !== "gemini" &&
            view.status.installed &&
            !view.status.loggedIn && (
              <div className="flex flex-wrap items-center gap-3">
                <p className="min-w-[12rem] flex-1 text-[13px] leading-[1.55] text-[var(--color-apple-muted)]">
                  {waitingLogin ? PROVIDERS[provider].waitHint : PROVIDERS[provider].loginHint}
                </p>
                <button
                  type="button"
                  className={primary}
                  disabled={waitingLogin}
                  onClick={() => void login(view.bridge, provider)}
                >
                  {waitingLogin ? "로그인 기다리는 중" : PROVIDERS[provider].loginButton}
                </button>
              </div>
            )}

          {view.kind === "ready" && provider && view.status.installed && view.status.loggedIn && (
            <StudyBox
              key={provider}
              bridge={view.bridge}
              provider={provider}
              authMethod={view.status.authMethod}
              apiKeySource={view.status.apiKeySource}
              onLoginRequired={() => void refresh()}
            />
          )}

          {view.kind === "ready" && provider === "gemini" && view.bridge.ai.openStudyFolder && (
            <AntigravityFolder bridge={view.bridge} />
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

const pickerItem =
  "inline-flex min-h-10 flex-1 items-center justify-center rounded-full px-3 text-[13px] wght-620 sm:flex-none sm:px-4";

function ProviderPicker({
  offered,
  value,
  onChange,
}: {
  offered: DesktopAiProvider[];
  value: DesktopAiProvider;
  onChange: (next: DesktopAiProvider) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="쓸 AI"
      className="mb-5 flex w-full gap-1 rounded-full bg-surface-strong p-1 sm:w-fit"
    >
      {offered.map((name) => (
        // biome-ignore lint/a11y/useSemanticElements: a pill group reads better than native radios here
        <button
          key={name}
          type="button"
          role="radio"
          aria-checked={value === name}
          onClick={() => onChange(name)}
          className={`${pickerItem} ${
            value === name
              ? "bg-[var(--color-apple-pearl)] text-[var(--color-apple-ink)] shadow-sm"
              : "text-[var(--color-apple-muted)] hover:text-[var(--color-apple-ink)]"
          }`}
        >
          {PROVIDERS[name].label}
        </button>
      ))}
    </div>
  );
}

/**
 * The key is typed into the desktop app's own window, never into this page. The
 * app checks it with Google and stores it encrypted on this computer.
 */
function GeminiKeyForm({ bridge, onSaved }: { bridge: DesktopBridge; onSaved: () => void }) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");

  async function enterKey() {
    if (!bridge.ai.promptGeminiKey) return;
    setOpening(true);
    setError("");
    try {
      const result = await bridge.ai.promptGeminiKey();
      if (!result.ok) setError(result.message);
      else if (result.data.saved) onSaved();
    } catch {
      setError(UNREACHABLE);
    } finally {
      setOpening(false);
    }
  }

  return (
    <div>
      <p className="text-[13px] leading-[1.55] text-[var(--color-apple-muted)]">
        Google AI Studio에서 받은 내 Gemini API 키로 연결해요. 키는 앱의 별도 창에서 넣고, 이 PC에만
        암호화해서 저장돼요. arch-campus 서버로는 보내지 않아요.
      </p>
      <p className="mt-1.5 text-[12px] leading-[1.55] text-[var(--color-apple-muted)]">
        Google AI Pro·Ultra를 구독 중이면 매달 들어오는 Google Cloud 크레딧을 Gemini API에 쓸 수
        있어요. Google 개발자 프로그램에서 크레딧을 받은 뒤 그 프로젝트로 키를 만들면 돼요.
      </p>
      <p className="mt-1.5 text-[12px] leading-[1.55] text-[var(--color-apple-muted)]">
        무료 키로 보낸 자료는 Google이 서비스 개선에 쓸 수 있어요. 개인정보가 든 자료는 넣지 마세요.
      </p>
      {!bridge.ai.promptGeminiKey && (
        <p className="mt-3 text-[12.5px] text-[var(--color-apple-muted)]">
          이 기능은 새 버전 앱에서 돼요. 앱을 다시 열면 업데이트가 확인돼요
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={primary}
          disabled={opening || !bridge.ai.promptGeminiKey}
          onClick={() => void enterKey()}
        >
          {opening ? "키 창이 열려 있어요" : "API 키 넣기"}
        </button>
        <button
          type="button"
          className={secondary}
          onClick={() => void bridge.ai.openInstallGuide("gemini")}
        >
          키 받으러 가기
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-[13px] text-[var(--color-urgent-strong)]">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Experimental: the student's own Antigravity (Google AI subscription) uses
 * arch-campus study tools in a folder on this PC. The student drives it; we never
 * send it prompts or touch its sign-in.
 */
function AntigravityFolder({ bridge }: { bridge: DesktopBridge }) {
  const [title, setTitle] = useState("");
  const [material, setMaterial] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function open() {
    if (!bridge.ai.openStudyFolder) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const result = await bridge.ai.openStudyFolder({ title, material });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setMaterial("");
      setMessage(
        result.data.materialFile
          ? `자료를 '${result.data.materialFile}'로 넣었어요. 열린 폴더에서 Antigravity를 실행해 주세요`
          : "공부 폴더를 열었어요. 그 폴더에서 Antigravity를 실행해 주세요",
      );
    } catch {
      setError(UNREACHABLE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="mt-6 border-t border-[var(--color-line)] pt-4">
      <summary className="inline-flex min-h-10 cursor-pointer items-center text-[13px] wght-620 text-[var(--color-apple-ink)]">
        Google AI 구독으로 쓰기
        <span className="ml-2 rounded-full bg-surface-strong px-2 py-0.5 text-[11px] wght-560 text-[var(--color-apple-muted)]">
          실험
        </span>
      </summary>
      <p className="mt-2 text-[12.5px] leading-[1.55] text-[var(--color-apple-muted)]">
        내 PC의 Google Antigravity가 arch-campus 공부 도구를 쓰게 해요. 자료를 공부 폴더에 넣고
        폴더를 열어 드려요. 그 폴더에서 Antigravity를 실행해 "자료로 복습 요약 만들어 줘"처럼 말하면
        돼요. 사용량은 내 구독에서 차감돼요.
      </p>
      <input
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={60}
        placeholder="자료 이름 (예: 3주차 광합성)"
        className="mt-3 block min-h-11 w-full rounded-[12px] border border-line bg-transparent px-3 text-[13.5px] wght-450"
        aria-label="자료 이름"
      />
      <textarea
        value={material}
        onChange={(event) => setMaterial(event.target.value)}
        maxLength={DESKTOP_MATERIAL_LIMIT}
        rows={4}
        placeholder="강의자료 내용을 붙여 넣어요 (비워 두면 폴더만 열어요)"
        aria-label="공부 폴더에 넣을 자료"
        className="mt-2 block w-full resize-y rounded-[12px] border border-line bg-transparent px-3 py-2.5 text-[13.5px] leading-[1.6] wght-450"
      />
      <button
        type="button"
        className={`${secondary} mt-3`}
        disabled={busy}
        onClick={() => void open()}
      >
        {busy ? "준비하는 중…" : "공부 폴더 열기"}
      </button>
      {message && (
        <p role="status" className="mt-2 text-[12.5px] text-[var(--color-apple-muted)]">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-[var(--color-urgent-strong)]">
          {error}
        </p>
      )}
    </details>
  );
}

function StudyBox({
  bridge,
  provider,
  authMethod,
  apiKeySource,
  onLoginRequired,
}: {
  bridge: DesktopBridge;
  provider: DesktopAiProvider;
  authMethod: string;
  apiKeySource?: string;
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
      // Older apps ignore `provider` and run Claude, which is what they offer.
      const result = await bridge.ai.run(
        provider === "claude"
          ? { task, material, question }
          : { provider, task, material, question },
      );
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
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p role="status" className="text-[13px] wght-620 text-[var(--color-apple-ink)]">
          {PROVIDERS[provider].account} 연결됨
          <span className="ml-1.5 wght-450 text-[var(--color-apple-muted)]">
            사용량은 {billingSource(provider, authMethod, apiKeySource)}
            에서 차감돼요
          </span>
        </p>
        {provider === "gemini" && bridge.ai.clearGeminiKey && (
          <button
            type="button"
            className="inline-flex min-h-10 items-center text-[12.5px] wght-560 text-[var(--color-apple-action)]"
            disabled={running !== null}
            onClick={async () => {
              const result = await bridge.ai.clearGeminiKey?.().catch(() => null);
              if (result?.ok) onLoginRequired();
              else setError("키를 지우지 못했어요. 앱을 다시 열어 주세요");
            }}
          >
            키 지우기
          </button>
        )}
      </div>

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
