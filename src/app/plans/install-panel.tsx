"use client";

import { Check, Copy, Download, Monitor, Share, Smartphone, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getDesktopBridge } from "@/lib/desktop-bridge";
import { DESKTOP_DOWNLOADS } from "../landing/downloads";
import { type GuideOs, InstallGuide } from "../landing/install-guide";
import { useInstall } from "../landing/platform";
import { focusSection } from "./jump";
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
    title: "내 AI 연결 확인",
    body: "첫 실행 도우미에서 AI를 골라요. Claude·ChatGPT는 그 회사 화면에서 로그인, Gemini는 API 키를 넣어요.",
  },
  {
    title: "첫 요약 만들어 보기",
    body: "설정의 '내 PC의 AI'에 강의 내용을 붙여 넣으면 내 AI가 요약·질문 답·문제를 만들어요.",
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

  function openGuide(next: GuideOs) {
    setChosenOs(next);
    window.setTimeout(() => focusSection("install-guide"), 120);
  }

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

      <p className={styles.warn}>
        <TriangleAlert size={17} aria-hidden />
        <span>
          베타 설치 파일은 아직 서명 전이에요(Mac은 Apple 공증 전, Windows는 코드 서명 전). 처음 열
          때 경고가 뜨고, 학교·회사 PC는 정책 때문에 설치가 막힐 수 있어요. 아래 그림 안내를 먼저
          확인해 주세요.
        </span>
      </p>

      <DownloadButtons os={os} onDownload={openGuide} />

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
          <div className={styles.installSplit}>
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
            <SendToPc />
          </div>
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

      {phone && <AiNeeds />}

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

      {(!phone || showDesktopOnPhone) && (DESKTOP_DOWNLOADS.mac || DESKTOP_DOWNLOADS.windows) && (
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

function DownloadButtons({ os, onDownload }: { os: GuideOs; onDownload: (os: GuideOs) => void }) {
  const { mac, macIntel, windows } = DESKTOP_DOWNLOADS;
  const url = os === "mac" ? mac : windows;
  if (!url) {
    return (
      <p className={styles.installBody}>
        {os === "mac" ? "Mac" : "Windows"}용 설치 파일을 준비하고 있어요. 그동안 웹에서 먼저 써
        보세요.
      </p>
    );
  }
  return (
    <div className={styles.installActions}>
      <a href={url} download className={styles.installButton} onClick={() => onDownload(os)}>
        <Download size={18} aria-hidden />
        {os === "windows" ? "Windows용 받기" : macIntel ? "Apple 칩 Mac용 받기" : "Mac용 받기"}
      </a>
      {os === "mac" && macIntel && (
        <a
          href={macIntel}
          download
          className={styles.installQuiet}
          onClick={() => onDownload("mac")}
        >
          Intel Mac용 받기
        </a>
      )}
      <span className={styles.installMeta}>
        {os === "windows"
          ? "Windows 64비트(x64)용"
          : "칩 종류는 Apple 메뉴 → 이 Mac에 관하여에서 확인해요"}
      </span>
      <span className={styles.installMeta}>
        받기가 안 되면{" "}
        <a href={RELEASES_URL} target="_blank" rel="noreferrer">
          공식 배포 페이지
        </a>
        에서 받아요
      </span>
    </div>
  );
}

function SendToPc() {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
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
      // Closing the share sheet is not a failure; anything else falls back to copy.
      if (!(error instanceof DOMException && error.name === "AbortError")) void copy();
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(PAGE_URL);
      setFailed(false);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setFailed(true);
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
          {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
          {copied ? "복사했어요" : "링크 복사"}
        </button>
      </div>
      <p className={styles.installHint} aria-live="polite">
        {copied
          ? "PC에서 이 링크를 열어 주세요."
          : failed
            ? "복사가 막혔어요. PC에서 archcampus.kr/plans 를 열어 주세요."
            : "archcampus.kr/plans"}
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
