"use client";

import { Download } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import styles from "./home.module.css";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type Platform = "ios" | "android" | "desktop";

/*
 * 브라우저가 주는 설치 이벤트는 한 번만 오고, 히어로 버튼과 설치 장면이 같이 쓴다.
 * 그래서 컴포넌트 밖에 한 번만 붙잡아 두고 둘 다 같은 값을 읽는다.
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
  const [platform, setPlatform] = useState<Platform>("desktop");
  const [standalone, setStandalone] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent;
    const ios =
      /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    setPlatform(ios ? "ios" : /Android/.test(ua) ? "android" : "desktop");
    setStandalone(
      window.matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
    );
  }, []);

  async function prompt() {
    const event = deferred;
    if (!event) return false;
    await event.prompt();
    await event.userChoice.catch(() => null);
    deferred = null;
    notify();
    return true;
  }

  return { canPrompt, platform, installed: standalone || justInstalled, prompt };
}

/** 히어로의 보조 버튼. 바로 설치할 수 있으면 설치 창을, 아니면 설치 안내로 내려 보낸다. */
export function InstallButton() {
  const { canPrompt, prompt } = useInstall();
  return (
    <button
      type="button"
      className={styles.ctaSecondary}
      onClick={async () => {
        if (canPrompt && (await prompt())) return;
        const target = document.getElementById("install");
        if (!target) return;
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        target.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
        document.getElementById("install-title")?.focus({ preventScroll: true });
      }}
    >
      <Download size={18} aria-hidden />
      앱으로 설치하기
    </button>
  );
}

const STEPS: Record<Platform, { label: string; steps: string[] }> = {
  ios: {
    label: "iPhone·iPad",
    steps: ["Safari로 이 페이지를 열어요", "아래쪽 공유 버튼을 눌러요", "홈 화면에 추가를 골라요"],
  },
  android: {
    label: "Android",
    steps: ["Chrome으로 이 페이지를 열어요", "오른쪽 위 메뉴를 눌러요", "앱 설치를 골라요"],
  },
  desktop: {
    label: "Windows·Mac",
    steps: [
      "Chrome이나 Edge로 이 페이지를 열어요",
      "주소창 오른쪽 설치 아이콘을 눌러요",
      "설치를 누르면 바탕화면에서 열려요",
    ],
  },
};

const ORDER: Platform[] = ["ios", "android", "desktop"];

/** 설치 장면. 지금 기기에 맞는 방법을 먼저 강조하고, 바로 설치가 되면 버튼 하나로 끝낸다. */
export function InstallSection() {
  const { canPrompt, platform, installed, prompt } = useInstall();

  return (
    <section id="install" className={styles.install} aria-labelledby="install-title">
      <div className={styles.installHead}>
        <h2 id="install-title" className={styles.headline} tabIndex={-1}>
          앱처럼 설치하고
          <br />
          바로 열어요
        </h2>
        <p className={styles.lede}>
          휴대폰 홈 화면이나 컴퓨터에 추가하면 주소창 없이 앱처럼 열려요. 앱 스토어를 거치지 않고,
          지금 쓰는 계정 그대로 이어져요.
        </p>
        {installed ? (
          <p className={styles.installDone} role="status">
            이 기기에는 이미 설치돼 있어요
          </p>
        ) : canPrompt ? (
          <button type="button" className={styles.ctaPrimary} onClick={() => void prompt()}>
            <Download size={18} aria-hidden />이 기기에 설치하기
          </button>
        ) : null}
      </div>

      <ol className={styles.installGrid} role="list">
        {ORDER.map((key) => (
          <li key={key} data-current={key === platform ? "" : undefined}>
            <p className={styles.installLabel}>
              {STEPS[key].label}
              {key === platform && <span>지금 쓰는 기기</span>}
            </p>
            <ol className={styles.installSteps} role="list">
              {STEPS[key].steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </li>
        ))}
      </ol>
      <p className={styles.offerNote}>Windows·Mac용 설치 파일도 준비하고 있어요.</p>
    </section>
  );
}
