"use client";

import { Check, Copy, Download, Monitor, Share, Smartphone } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getDesktopBridge } from "@/lib/desktop-bridge";
import { DESKTOP_DOWNLOADS } from "../landing/downloads";
import { type GuideOs, InstallGuide } from "../landing/install-guide";
import { useInstall } from "../landing/platform";
import styles from "./plans.module.css";

const PAGE_URL = "https://archcampus.kr/plans#install";

const PHONE_STEPS = {
  ios: ["Safari로 이 페이지를 열고", "아래쪽 공유 버튼을 누른 뒤", "홈 화면에 추가를 골라요"],
  android: ["Chrome으로 이 페이지를 열고", "오른쪽 위 메뉴를 누른 뒤", "앱 설치를 골라요"],
} as const;

const AFTER_STEPS = [
  { title: "앱을 열고 로그인", body: "웹에서 쓰던 계정 그대로. 처음이면 앱에서 바로 가입해요." },
  {
    title: "쓰는 AI 고르기",
    body: "첫 실행 도우미에서 Claude·ChatGPT·Gemini 중 하나를 골라 그 회사 화면에서 로그인해요.",
  },
  { title: "자료 하나 올리기", body: "강의자료를 넣으면 내 AI가 요약과 문제를 만들어요." },
] as const;

/**
 * 설치형 앱 받기. 지금 기기에 맞는 길을 먼저 보여 준다.
 * PC: 이 운영체제용 버튼 하나를 크게. 휴대폰: PC로 링크를 넘기고, 휴대폰은 홈 화면에 추가.
 * 이미 설치형 앱 안이면 받기 대신 설정으로 보낸다.
 */
export function InstallPanel() {
  const { canPrompt, platform, installed, prompt } = useInstall();
  const [inDesktopApp, setInDesktopApp] = useState(false);
  const [guideOs, setGuideOs] = useState<GuideOs | null>(null);

  useEffect(() => {
    setInDesktopApp(getDesktopBridge() !== null);
  }, []);

  const phone = platform === "ios" || platform === "android";
  const desktopOs: GuideOs = platform === "windows" ? "windows" : "mac";
  const shownGuide = guideOs ?? desktopOs;
  const hasDownloads = Boolean(DESKTOP_DOWNLOADS.mac || DESKTOP_DOWNLOADS.windows);

  function openGuide(os: GuideOs) {
    setGuideOs(os);
    window.setTimeout(() => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document
        .getElementById("install-guide")
        ?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }, 120);
  }

  return (
    <section id="install" className={styles.install} aria-labelledby="install-title">
      <h2 id="install-title" className={styles.sectionTitle}>
        설치형 앱 받기
      </h2>
      <p className={styles.sectionLede}>
        내 AI 연결은 PC 앱에서 해요. 화면과 계정은 웹과 똑같아서 새로 배울 건 없어요.
      </p>

      {inDesktopApp ? (
        <div className={styles.installMain}>
          <p className={styles.installTitle}>
            <Check size={20} aria-hidden />
            이미 설치형 앱에서 보고 있어요
          </p>
          <p className={styles.installBody}>설정에서 쓰는 AI를 연결하면 바로 시작돼요.</p>
          <Link href="/dashboard/settings#desktop-ai-heading" className={styles.installButton}>
            내 AI 연결하러 가기
          </Link>
        </div>
      ) : phone ? (
        <PhoneInstall
          platform={platform}
          canPrompt={canPrompt}
          installed={installed}
          prompt={prompt}
        />
      ) : (
        <div className={styles.installMain}>
          <p className={styles.installTitle}>
            <Monitor size={20} aria-hidden />
            {platform === "windows"
              ? "이 Windows PC에 설치"
              : platform === "mac"
                ? "이 Mac에 설치"
                : "PC에 설치"}
          </p>
          <DesktopButtons
            os={platform === "windows" ? "windows" : platform === "mac" ? "mac" : null}
            onGuide={openGuide}
          />
        </div>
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

      {!phone && !inDesktopApp && hasDownloads && (
        <InstallGuide os={shownGuide} onChange={setGuideOs} />
      )}
    </section>
  );
}

function DesktopButtons({ os, onGuide }: { os: GuideOs | null; onGuide: (os: GuideOs) => void }) {
  const { mac, macIntel, windows } = DESKTOP_DOWNLOADS;
  if (!mac && !windows) {
    return (
      <p className={styles.installBody}>
        설치 파일을 준비하고 있어요. 그동안 웹에서 먼저 써 보세요.
      </p>
    );
  }
  const macButton = mac && (
    <a href={mac} download className={styles.installButton} onClick={() => onGuide("mac")}>
      <Download size={18} aria-hidden />
      {macIntel ? "Apple 칩 Mac용 받기" : "Mac용 받기"}
    </a>
  );
  const winButton = windows && (
    <a href={windows} download className={styles.installButton} onClick={() => onGuide("windows")}>
      <Download size={18} aria-hidden />
      Windows용 받기
    </a>
  );
  const first = os === "windows" ? winButton : macButton;
  const second = os === "windows" ? macButton : winButton;

  return (
    <>
      <p className={styles.installBody}>
        받은 파일을 열면 설치가 끝나고 앱이 저절로 열려요. 처음 한 번은 아래 안내대로 확인을 눌러
        주세요.
      </p>
      <div className={styles.installActions}>
        {os ? (
          first
        ) : (
          <>
            {macButton}
            {winButton}
          </>
        )}
        {os && second && (
          <span className={styles.installOther}>
            다른 PC용:{" "}
            <a
              href={(os === "windows" ? mac : windows) ?? "#"}
              download
              onClick={() => onGuide(os === "windows" ? "mac" : "windows")}
            >
              {os === "windows" ? "Mac" : "Windows"}
            </a>
          </span>
        )}
        {macIntel && os !== "windows" && (
          <a
            href={macIntel}
            download
            className={styles.installOther}
            onClick={() => onGuide("mac")}
          >
            Intel Mac이라면 여기서 받기
          </a>
        )}
      </div>
    </>
  );
}

function PhoneInstall({
  platform,
  canPrompt,
  installed,
  prompt,
}: {
  platform: "ios" | "android" | string;
  canPrompt: boolean;
  installed: boolean;
  prompt: () => Promise<void>;
}) {
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    setCanShare(typeof navigator.share === "function");
  }, []);

  async function share() {
    try {
      await navigator.share({
        title: "arch 설치형 앱 받기",
        text: "PC에서 이 링크를 열면 arch 설치 파일을 받을 수 있어요.",
        url: PAGE_URL,
      });
    } catch {
      // Closing the share sheet throws; nothing to do.
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(PAGE_URL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const steps = platform === "android" ? PHONE_STEPS.android : PHONE_STEPS.ios;

  return (
    <div className={styles.installSplit}>
      <div className={styles.installMain}>
        <p className={styles.installTitle}>
          <Monitor size={20} aria-hidden />
          PC에서 이어서 받기
        </p>
        <p className={styles.installBody}>
          휴대폰에서는 내 AI를 연결할 수 없어서, 설치는 PC에서 해요. 이 링크를 나에게 보내 두고
          PC에서 열어 주세요.
        </p>
        <div className={styles.installActions}>
          {canShare && (
            <button type="button" className={styles.installButton} onClick={() => void share()}>
              <Share size={18} aria-hidden />
              PC로 링크 보내기
            </button>
          )}
          <button
            type="button"
            className={canShare ? styles.installQuiet : styles.installButton}
            onClick={() => void copy()}
          >
            {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
            {copied ? "복사했어요" : "링크 복사"}
          </button>
        </div>
        <p className={styles.installHint}>카카오톡 나에게 보내기나 메모에 붙여 두면 편해요.</p>
      </div>

      <div className={styles.installSide}>
        <p className={styles.installTitle}>
          <Smartphone size={20} aria-hidden />
          휴대폰은 홈 화면에 추가
        </p>
        <p className={styles.installBody}>
          일정 확인, 복습, 녹음은 휴대폰이 편해요. 앱 스토어 없이 앱처럼 열려요.
        </p>
        {installed ? (
          <p className={styles.installDone}>이 휴대폰에는 이미 추가돼 있어요</p>
        ) : canPrompt ? (
          <button type="button" className={styles.installQuiet} onClick={() => void prompt()}>
            <Download size={18} aria-hidden />홈 화면에 추가
          </button>
        ) : (
          <ol className={styles.phoneSteps}>
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}
