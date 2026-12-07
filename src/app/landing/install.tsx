"use client";

import { ChevronRight, Download, Globe, Monitor, Smartphone } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { DESKTOP_DOWNLOADS } from "./downloads";
import styles from "./home.module.css";
import { type GuideOs, InstallGuide } from "./install-guide";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type Platform = "ios" | "android" | "windows" | "mac" | "other";

/*
 * 브라우저가 주는 설치 이벤트는 한 번만 온다. 컴포넌트 밖에 한 번만 붙잡아 두고 읽는다.
 */
let deferred: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installed = true;
    notify();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) {
    return "ios";
  }
  if (/Android/.test(ua)) return "android";
  if (/Windows/.test(ua)) return "windows";
  if (/Macintosh/.test(ua)) return "mac";
  return "other";
}

function useInstall() {
  const canPrompt = useSyncExternalStore(
    subscribe,
    () => deferred !== null,
    () => false,
  );
  const justInstalled = useSyncExternalStore(
    subscribe,
    () => installed,
    () => false,
  );
  const [platform, setPlatform] = useState<Platform>("other");
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    setPlatform(detectPlatform());
    setStandalone(
      window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
    );
  }, []);

  async function prompt() {
    const event = deferred;
    if (!event) return;
    await event.prompt();
    await event.userChoice.catch(() => null);
    deferred = null;
    notify();
  }

  return { canPrompt, platform, installed: standalone || justInstalled, prompt };
}

const FEATURES = [
  { name: "일정", body: "시간표 사진과 강의계획서로 한 학기 수업·시험·과제가 캘린더에 들어가요" },
  { name: "공부", body: "강의자료를 넣으면 과목별로 요약, 연습 문제, 복습 카드까지 이어져요" },
  {
    name: "복습",
    body: "잊을 때쯤 다시 볼 카드를 먼저 보여 주고, 틀린 문제는 근거와 함께 다시 나와요",
  },
  { name: "도구", body: "과제 공지를 넣으면 제출 조건표를 만들고 초안 준비까지 도와요" },
] as const;

const SHOTS = [
  {
    label: "홈",
    src: "/landing/app-home-phone.jpg",
    alt: "휴대폰 홈 화면. 다음 수업과 오늘 흐름이 보인다.",
  },
  {
    label: "공부",
    src: "/landing/app-study-phone.jpg",
    alt: "휴대폰 공부 화면. 과목마다 넣기, 요약, 문제, 복습 단계와 다음 할 일 버튼이 있다.",
  },
  {
    label: "도구",
    src: "/landing/app-tools-phone.jpg",
    alt: "휴대폰 도구 화면. 과제 공지를 넣으면 조건표를 만드는 단계가 보인다.",
  },
] as const;

const MOBILE_STEPS: Record<"ios" | "android", string[]> = {
  ios: ["Safari로 이 페이지를 열고", "아래쪽 공유 버튼을 누른 뒤", "홈 화면에 추가를 골라요"],
  android: ["Chrome으로 이 페이지를 열고", "오른쪽 위 메뉴를 누른 뒤", "앱 설치를 골라요"],
};

/**
 * 첫 화면 바로 다음 장면. 서비스 소개, 실제 휴대폰 화면, 기기별 받기 버튼을 한곳에 둔다.
 * 지금 쓰는 기기에 맞는 받기 방법을 맨 앞에 놓는다.
 */
export function StartSection() {
  const { canPrompt, platform, installed, prompt } = useInstall();
  const [guideOs, setGuideOs] = useState<GuideOs | null>(null);
  const shownGuide: GuideOs = guideOs ?? (platform === "windows" ? "windows" : "mac");
  /** 내려받기는 그대로 진행되고, 막히기 전에 볼 수 있게 설치 안내로 내려간다. */
  const openGuide = (os: GuideOs) => {
    setGuideOs(os);
    window.setTimeout(() => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document
        .getElementById("install-guide")
        ?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }, 120);
  };
  const mobileSteps = platform === "android" ? MOBILE_STEPS.android : MOBILE_STEPS.ios;

  const cards = [
    {
      key: "windows" as const,
      icon: Monitor,
      title: "Windows",
      body: "설치 파일을 받아 실행하면 바탕화면에서 바로 열려요",
      action: DESKTOP_DOWNLOADS.windows ? (
        <>
          <a
            href={DESKTOP_DOWNLOADS.windows}
            className={styles.startButton}
            download
            onClick={() => openGuide("windows")}
          >
            <Download size={17} aria-hidden />
            Windows용 받기
          </a>
          <button
            type="button"
            className={styles.startAltLink}
            onClick={() => openGuide("windows")}
          >
            처음 실행 안내 보기
          </button>
        </>
      ) : (
        <span className={styles.startPending}>설치 파일 준비 중</span>
      ),
    },
    {
      key: "mac" as const,
      icon: Monitor,
      title: "Mac",
      body: "pkg 파일을 열면 설치가 진행되고, 끝나면 앱이 저절로 열려요",
      action: DESKTOP_DOWNLOADS.mac ? (
        <>
          <a
            href={DESKTOP_DOWNLOADS.mac}
            className={styles.startButton}
            download
            onClick={() => openGuide("mac")}
          >
            <Download size={17} aria-hidden />
            {DESKTOP_DOWNLOADS.macIntel ? "Apple 칩 Mac용 받기" : "Mac용 받기"}
          </a>
          {DESKTOP_DOWNLOADS.macIntel && (
            <a
              href={DESKTOP_DOWNLOADS.macIntel}
              className={styles.startAltLink}
              download
              onClick={() => openGuide("mac")}
            >
              Intel Mac이라면 여기서 받기
            </a>
          )}
          <button type="button" className={styles.startAltLink} onClick={() => openGuide("mac")}>
            처음 실행 안내 보기
          </button>
        </>
      ) : (
        <span className={styles.startPending}>설치 파일 준비 중</span>
      ),
    },
    {
      key: "mobile" as const,
      icon: Smartphone,
      title: "iPhone·Android",
      body: "앱 스토어 없이 홈 화면에 추가하면 앱처럼 열려요",
      action: installed ? (
        <span className={styles.startDone}>이 기기에는 이미 설치돼 있어요</span>
      ) : canPrompt ? (
        <button type="button" className={styles.startButton} onClick={() => void prompt()}>
          <Download size={17} aria-hidden />홈 화면에 추가
        </button>
      ) : (
        <ol className={styles.startSteps}>
          {mobileSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      ),
    },
  ];

  const current =
    platform === "windows"
      ? "windows"
      : platform === "mac"
        ? "mac"
        : platform === "other"
          ? null
          : "mobile";
  const ordered = current
    ? [...cards.filter((c) => c.key === current), ...cards.filter((c) => c.key !== current)]
    : cards;

  return (
    <section id="start" className={styles.start} aria-labelledby="start-title">
      <div className={styles.startIntro}>
        <p className={styles.startKicker}>바로 시작해 보세요</p>
        <h2 id="start-title" className={styles.headline} tabIndex={-1}>
          설치하고, 이번 학기를
          <br />
          통째로 맡겨 보세요
        </h2>
        <p className={styles.lede}>
          arch는 시간표, 강의자료, 과제 공지를 한곳에 모아 오늘 할 일과 복습할 것을 먼저 보여 주는
          대학생 학기 앱이에요. 한 번 넣은 자료는 학기 내내 이어져요.
        </p>
      </div>

      <ul className={styles.startGrid} aria-label="기기별로 받기">
        {ordered.map((card) => (
          <li key={card.key} data-current={card.key === current ? "" : undefined}>
            <p className={styles.startCardTitle}>
              <card.icon size={18} aria-hidden />
              {card.title}
              {card.key === current && <span>지금 쓰는 기기</span>}
            </p>
            <p className={styles.startCardBody}>{card.body}</p>
            {card.action}
          </li>
        ))}
        <li>
          <p className={styles.startCardTitle}>
            <Globe size={18} aria-hidden />
            브라우저
          </p>
          <p className={styles.startCardBody}>설치 없이 지금 이 브라우저에서 바로 써도 돼요</p>
          <Link href="/signup" className={styles.startButton}>
            웹에서 바로 쓰기
            <ChevronRight size={17} aria-hidden />
          </Link>
        </li>
      </ul>

      {(DESKTOP_DOWNLOADS.mac || DESKTOP_DOWNLOADS.windows) && (
        <InstallGuide os={shownGuide} onChange={setGuideOs} />
      )}

      <dl className={styles.startFeatures}>
        {FEATURES.map((feature) => (
          <div key={feature.name}>
            <dt>{feature.name}</dt>
            <dd>{feature.body}</dd>
          </div>
        ))}
      </dl>

      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: 좁은 화면에서 가로로 넘기는 목록이라 키보드로도 스크롤할 수 있게 포커스를 받는다 */}
      <ul className={styles.startShots} tabIndex={0} aria-label="휴대폰으로 본 실제 화면">
        {SHOTS.map((shot) => (
          <li key={shot.src}>
            <div className={styles.startPhone}>
              <Image
                src={shot.src}
                alt={shot.alt}
                width={780}
                height={1688}
                sizes="(max-width: 639px) 60vw, 260px"
              />
            </div>
            <span>{shot.label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
