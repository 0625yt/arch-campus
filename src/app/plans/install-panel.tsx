"use client";

import { Check, Copy, Download, Monitor, Share, Smartphone, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getDesktopBridge } from "@/lib/desktop-bridge";
import { DESKTOP_DOWNLOAD_SHARED, DESKTOP_DOWNLOADS, hasDesktopFile } from "../landing/downloads";
import { type GuideOs, InstallGuide } from "../landing/install-guide";
import { useInstall } from "../landing/platform";
import styles from "./plans.module.css";
import { useSignedIn } from "./use-signed-in";

const PAGE_URL = "https://archcampus.kr/plans#install";
const RELEASES_URL = "https://github.com/0625yt/arch-campus/releases/latest";

const PHONE_STEPS = {
  ios: ["Safari 아래쪽 공유 버튼을 누르고", "홈 화면에 추가를 골라요"],
  android: ["Chrome 오른쪽 위 메뉴를 누르고", "앱 설치를 골라요"],
} as const;

/** Which AI each student can connect, and what they need before downloading. */
const AIS = [
  {
    name: "Claude",
    need: "PC에 Claude Code 설치, 그리고 Claude Code를 쓸 수 있는 Claude 유료 요금제(Pro 이상)",
  },
  {
    name: "ChatGPT",
    need: "PC에 Codex CLI 설치, 그리고 Codex를 쓸 수 있는 ChatGPT 계정. 쓸 수 있는 양은 내 요금제를 따라요",
  },
  {
    name: "Gemini",
    need: "Google AI Studio에서 만든 Gemini API 키. 무료 한도를 넘으면 요청이 제한되고, 결제를 설정한 프로젝트는 Google 요금이 나와요",
  },
] as const;

const AFTER_STEPS = [
  {
    title: "같은 계정으로 로그인",
    body: "웹에서 쓰던 계정 그대로. 처음이면 앱에서 바로 가입해요.",
  },
  {
    title: "AI 설정 열기",
    body: "첫 실행 도우미 마지막에 'AI 설정 열기'를 눌러요. 설정의 '내 PC의 AI'에서 쓸 AI를 골라요. Gemini는 여기서 API 키를 넣어요.",
  },
  {
    title: "첫 요약 만들어 보기",
    body: "같은 화면에 강의 내용을 붙여 넣고 요약을 눌러요. 지금은 결과가 이 화면에만 보이고 계정에 저장되지 않아요.",
  },
] as const;

/** In-app browsers (KakaoTalk, Naver, Instagram…) often block file downloads. */
function isInAppBrowser() {
  return /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent);
}

/**
 * 설치형 앱 받기. 기기 감지는 제안까지만 하고, 운영체제는 언제든 직접 바꿀 수 있다.
 * 휴대폰·태블릿은 "이 기기는 웹으로"를 먼저, PC 설치는 링크를 넘기는 길로.
 * 이미 설치형 앱 안이면 받기 대신 설정의 AI 연결로 보낸다.
 */
export function InstallPanel() {
  const signedIn = useSignedIn();
  const { canPrompt, platform, installed, prompt } = useInstall();
  const [inDesktopApp, setInDesktopApp] = useState(false);
  const [inApp, setInApp] = useState(false);
  const [ready, setReady] = useState(false);
  const [chosenOs, setChosenOs] = useState<GuideOs | null>(null);
  const [showDesktopOnPhone, setShowDesktopOnPhone] = useState(false);

  useEffect(() => {
    setInDesktopApp(getDesktopBridge() !== null);
    setInApp(isInAppBrowser());
    setReady(true);
  }, []);

  const phone = platform === "ios" || platform === "android";
  const detectedOs: GuideOs | null =
    platform === "windows" ? "windows" : platform === "mac" ? "mac" : null;
  const os: GuideOs = chosenOs ?? detectedOs ?? "mac";
  const webHref = signedIn ? "/dashboard" : "/signup";

  const osHasFile = hasDesktopFile(os);

  if (inDesktopApp) {
    return (
      <Section>
        <div className={styles.installMain}>
          <p className={styles.installTitle}>
            <Check size={20} aria-hidden />
            이미 PC 앱에서 보고 있어요
          </p>
          <p className={styles.installBody}>설정에서 쓰는 AI를 연결하면 바로 시작돼요.</p>
          <div className={styles.installActions}>
            <Link href="/dashboard/settings#desktop-ai-heading" className={styles.installButton}>
              내 AI 연결하러 가기
            </Link>
          </div>
        </div>
        <AiNeeds />
      </Section>
    );
  }

  const desktopCard = (
    <div className={styles.installMain}>
      <div className={styles.installHead}>
        <p className={styles.installTitle}>
          <Monitor size={20} aria-hidden />
          PC 앱 내려받기
        </p>
        <fieldset className={styles.osTabs} aria-label="운영체제">
          {(["mac", "windows"] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={os === key}
              className={styles.osTab}
              onClick={() => setChosenOs(key)}
            >
              {key === "mac" ? "Mac" : "Windows"}
              {key === detectedOs && <span className={styles.osHere}>이 기기</span>}
            </button>
          ))}
        </fieldset>
      </div>

      {ready && !detectedOs && !phone && (
        <p className={styles.installBody}>
          기기를 확인하지 못했어요. Mac이나 Windows를 직접 골라 주세요. 그 밖의 기기에서는 웹으로 쓸
          수 있어요.
        </p>
      )}

      {osHasFile && (
        <p className={styles.warn}>
          <TriangleAlert size={17} aria-hidden />
          <span>
            베타 설치 파일은 아직 서명 전이에요(Mac은 Apple 공증 전, Windows는 코드 서명 전). 처음
            열 때 경고가 뜨고, 학교·회사 PC는 정책 때문에 설치가 막힐 수 있어요.{" "}
            <a href="#install-guide">설치 안내 먼저 보기</a>
          </span>
        </p>
      )}

      {/* Both stay in the server HTML; the detected or chosen system is the one shown. */}
      {(["mac", "windows"] as const).map((key) => (
        <div key={key} hidden={os !== key}>
          <DownloadButtons os={key} />
        </div>
      ))}

      <p className={styles.installFoot}>
        설치가 어렵거나 학교 PC라면 <Link href={webHref}>웹에서 계속</Link>할 수 있어요.
      </p>
    </div>
  );

  return (
    <Section>
      {inApp && (
        <p className={styles.warnPlain}>
          <TriangleAlert size={17} aria-hidden />
          <span>
            카카오톡 같은 앱 안에서는 내려받기가 막힐 수 있어요. 화면 메뉴에서 &apos;다른 브라우저로
            열기&apos;를 눌러 주세요.
          </span>
        </p>
      )}

      {phone ? (
        <>
          <div className={styles.installMain}>
            <p className={styles.installTitle}>
              <Smartphone size={20} aria-hidden />이 기기에서는 웹으로
            </p>
            <p className={styles.installBody}>
              휴대폰·태블릿에서는 웹으로 공부할 수 있어요. 내 AI 연결은 Windows·Mac 앱에서 해요.
            </p>
            <div className={styles.installActions}>
              <Link href={webHref} className={styles.installButton}>
                {signedIn ? "내 학기 열기" : "이 기기에서 웹으로 시작"}
              </Link>
            </div>
            <PhoneHomeScreen
              platform={platform}
              canPrompt={canPrompt}
              installed={installed}
              prompt={prompt}
            />
          </div>
          <AiNeeds />
          <SendToPc />
          {showDesktopOnPhone ? (
            <div className={styles.phoneDesktop}>{desktopCard}</div>
          ) : (
            <button
              type="button"
              className={styles.textButton}
              onClick={() => setShowDesktopOnPhone(true)}
            >
              PC용 설치 파일 직접 보기
            </button>
          )}
        </>
      ) : (
        <>
          <AiNeeds />
          {desktopCard}
        </>
      )}

      <ol className={styles.after} aria-label="설치한 다음">
        {AFTER_STEPS.map((step, index) => (
          <li key={step.title}>
            <span className={styles.afterNum} aria-hidden>
              {index + 1}
            </span>
            <span className={styles.afterTitle}>{step.title}</span>
            <span className={styles.afterBody}>{step.body}</span>
          </li>
        ))}
      </ol>

      {(!phone || showDesktopOnPhone) && osHasFile && (
        <InstallGuide os={os} onChange={setChosenOs} />
      )}
    </Section>
  );
}

function Section({ children }: { children: React.ReactNode }) {
  return (
    <section id="install" className={styles.install} aria-labelledby="install-title">
      <h2 id="install-title" className={styles.sectionTitle}>
        PC 앱 받기
      </h2>
      <p className={styles.sectionLede}>
        화면과 계정은 웹과 똑같아요. 다른 점은 하나, 내 AI로 요약과 문제를 만들 수 있어요.
      </p>
      {children}
    </section>
  );
}

function AiNeeds() {
  return (
    <div className={styles.needs}>
      <h3 className={styles.needsTitle}>연결할 수 있는 AI와 준비물</h3>
      <ul>
        {AIS.map((ai) => (
          <li key={ai.name}>
            <span className={styles.needsName}>{ai.name}</span>
            <span className={styles.needsBody}>{ai.need}</span>
          </li>
        ))}
      </ul>
      <p className={styles.needsFoot}>
        하나만 있으면 돼요. 없어도 앱은 쓸 수 있고, AI는 arch의 AI 맛보기로 써요.
      </p>
    </div>
  );
}

function DownloadButtons({ os }: { os: GuideOs }) {
  const { mac, macIntel, windows } = DESKTOP_DOWNLOADS;
  const releases = (
    <span className={styles.installMeta}>
      받기가 안 되면{" "}
      <a href={RELEASES_URL} target="_blank" rel="noreferrer">
        공식 배포 페이지
      </a>
      에서 받아요
    </span>
  );

  // Only the shared variable is set: one release page for both systems.
  if (DESKTOP_DOWNLOAD_SHARED && mac) {
    return (
      <div className={styles.installActions}>
        <a href={mac} target="_blank" rel="noreferrer" className={styles.installButton}>
          <Download size={18} aria-hidden />
          설치 파일 받으러 가기
        </a>
        <span className={styles.installMeta}>
          {os === "windows" ? "Windows는 .exe 파일을 받아요" : "Mac은 .pkg 파일을 받아요"}
        </span>
      </div>
    );
  }

  if (os === "windows") {
    if (!windows) return <Preparing label="Windows" releases={releases} />;
    return (
      <div className={styles.installActions}>
        <a href={windows} download className={styles.installButton}>
          <Download size={18} aria-hidden />
          Windows용 받기
        </a>
        <span className={styles.installMeta}>Windows 64비트(x64)용</span>
        {releases}
      </div>
    );
  }

  if (!mac && !macIntel) return <Preparing label="Mac" releases={releases} />;
  return (
    <div className={styles.installActions}>
      {mac && (
        <a href={mac} download className={styles.installButton}>
          <Download size={18} aria-hidden />
          {macIntel ? "Apple 칩 Mac용 받기" : "Mac용 받기"}
        </a>
      )}
      {macIntel && (
        <a href={macIntel} download className={mac ? styles.installQuiet : styles.installButton}>
          {!mac && <Download size={18} aria-hidden />}
          Intel Mac용 받기
        </a>
      )}
      {mac && macIntel && (
        <span className={styles.installMeta}>
          칩 종류는 Apple 메뉴 → 이 Mac에 관하여에서 확인해요
        </span>
      )}
      {releases}
    </div>
  );
}

function Preparing({ label, releases }: { label: string; releases: React.ReactNode }) {
  return (
    <div className={styles.installActions}>
      <p className={styles.installBody}>
        {label}용 설치 파일을 준비하고 있어요. 그동안 웹에서 먼저 써 보세요.
      </p>
      {releases}
    </div>
  );
}

type ShareStatus = "idle" | "copied" | "failed";

function SendToPc() {
  const [status, setStatus] = useState<ShareStatus>("idle");
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    setCanShare(typeof navigator.share === "function");
  }, []);

  async function share() {
    try {
      await navigator.share({
        title: "arch PC 앱 받기",
        text: "PC에서 이 링크를 열면 arch 설치 파일을 받을 수 있어요.",
        url: PAGE_URL,
      });
    } catch (error) {
      // Closing the sheet is not a failure. Anything else (no share target, blocked) copies instead.
      const aborted = error instanceof DOMException && error.name === "AbortError";
      if (!aborted) void copy();
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(PAGE_URL);
      setStatus("copied");
      window.setTimeout(() => setStatus((s) => (s === "copied" ? "idle" : s)), 2500);
    } catch {
      setStatus("failed");
    }
  }

  return (
    <div className={styles.installSide}>
      <p className={styles.installTitle}>
        <Monitor size={20} aria-hidden />
        PC로 설치 링크 보내기
      </p>
      <p className={styles.installBody}>
        내 AI를 쓰려면 PC에 앱을 깔아요. 링크를 카카오톡 나에게 보내기나 메모로 넘겨 두고 PC에서
        열어 주세요.
      </p>
      <div className={styles.installActions}>
        {canShare && (
          <button type="button" className={styles.installQuiet} onClick={() => void share()}>
            <Share size={18} aria-hidden />
            링크 보내기
          </button>
        )}
        <button type="button" className={styles.installQuiet} onClick={() => void copy()}>
          {status === "copied" ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
          {status === "copied" ? "복사했어요" : "링크 복사"}
        </button>
      </div>
      <p className={styles.installHint}>{PAGE_URL.replace("https://", "")}</p>
      <p className={styles.installHint} aria-live="polite">
        {status === "copied"
          ? "복사했어요. PC에서 이 주소를 열어 주세요."
          : status === "failed"
            ? "복사가 막혔어요. 위 주소를 PC 브라우저에 직접 입력해 주세요."
            : ""}
      </p>
    </div>
  );
}

function PhoneHomeScreen({
  platform,
  canPrompt,
  installed,
  prompt,
}: {
  platform: string;
  canPrompt: boolean;
  installed: boolean;
  prompt: () => Promise<void>;
}) {
  if (installed) {
    return <p className={styles.installDone}>홈 화면에 이미 추가돼 있어요</p>;
  }
  if (canPrompt) {
    return (
      <button type="button" className={styles.textButtonLight} onClick={() => void prompt()}>
        홈 화면에 추가하기
      </button>
    );
  }
  const steps = platform === "android" ? PHONE_STEPS.android : PHONE_STEPS.ios;
  return (
    <p className={styles.installHint}>
      앱처럼 쓰려면 {steps[0]} {steps[1]}.
    </p>
  );
}
