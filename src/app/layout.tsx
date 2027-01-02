import type { Metadata, Viewport } from "next";
import { PwaStatus } from "@/components/pwa-status";
import { SoftPress } from "@/components/soft-motion";
// Self-hosted Pretendard (OFL 1.1, license in the file header): unicode-range
// subsets load on demand, with no third-party CDN on the critical path.
import "./fonts/pretendard/pretendard.css";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://archcampus.kr"),
  title: {
    default: "arch — 대학 생활을 놓치지 않게",
    template: "%s · arch",
  },
  description:
    "강의계획서에서 시험·과제 일정을 찾고, 강의자료를 요약·문제·오답 복습으로 이어주는 대학생 학습 도구.",
  applicationName: "arch",
  authors: [{ name: "arch" }],
  keywords: [
    "대학생",
    "학기 관리",
    "강의자료 정리",
    "시간표",
    "AI 학습 보조",
    "독후감",
    "발표 자료",
    "보고서",
  ],
  // Next.js 16 — src/app/icon.svg·apple-icon.svg가 자동으로 favicon·apple-touch-icon으로 wiring.
  // 아래 명시는 일부 구버전 브라우저·서버 사이드 파서 안전망.
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/pwa/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    url: "https://archcampus.kr",
    siteName: "arch",
    title: "arch — 대학 생활을 놓치지 않게",
    description:
      "강의계획서에서 시험·과제 일정을 찾고, 강의자료를 요약·문제·오답 복습으로 이어줍니다.",
    images: [
      {
        url: "/opengraph-image.svg",
        width: 1200,
        height: 630,
        alt: "arch — 마감은 놓치지 않고, 시험공부는 미루지 않게",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "arch — 대학 생활을 놓치지 않게",
    description: "강의계획서에서 일정을 찾고, 강의자료를 문제·복습으로",
    images: ["/opengraph-image.svg"],
  },
};

/**
 * 모바일 viewport — Next.js 16 viewport export 패턴.
 *
 * - width=device-width + initialScale=1: 디바이스 폭 그대로 매핑.
 * - 확대 제한을 두지 않아 필요한 사용자가 핀치 줌을 사용할 수 있게 함.
 * - viewportFit=cover: iOS 노치·홈 인디케이터 영역까지 사용. safe-area-inset-* CSS로 안전 영역 확보.
 *   (이 옵션 없으면 env(safe-area-inset-*) 값이 0 — 모바일 nav가 노치에 가림)
 * - 상단 상태바 색(theme-color)은 화면 모드에 따라 달라서 themeBootstrap이 넣는다.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/**
 * Theme bootstrap — hydration 전에 localStorage 읽어 dataset에 박는 inline script.
 * React state로 처리하면 first paint = light → CSR = dark 깜빡임이 보임.
 * dangerouslySetInnerHTML로 raw script 11줄.
 *
 * data-theme="dark"는 globals.css의 html[data-theme="dark"] 블록을 활성화.
 * 무지정이면 :root 라이트 토큰 그대로.
 *
 * Without a stored choice the device setting decides, also when it changes while the page is open.
 * lib/theme.ts announces a new choice with the arch-theme event; only this script applies it.
 *
 * data-opening: the app was just opened (home screen or PC app, not a browser tab), so the
 * student's pal shows first (components/pal/opening.tsx). Session storage starts empty each time
 * the app is opened, so moving between screens or reloading does not bring it back.
 * arch-met: public/opening.html showed the pal at this time and handed over to this page.
 */
const themeBootstrap = `
(function() {
  try {
    var root = document.documentElement;
    var device = matchMedia('(prefers-color-scheme: dark)');
    var bar = document.head.appendChild(document.createElement('meta'));
    var choice = null;
    bar.name = 'theme-color';
    var apply = function () {
      var dark = choice === 'dark' || (choice !== 'light' && device.matches);
      if (dark) root.setAttribute('data-theme', 'dark');
      else root.removeAttribute('data-theme');
      bar.content = dark ? '#0f1115' : '#fafafa';
    };
    try { choice = localStorage.getItem('arch-theme'); } catch (e) {}
    apply();
    // The toggle is in the server HTML before React listens to it; a tap in that gap lands here.
    addEventListener('click', function (event) {
      var target = event.target;
      if (!target.closest || !target.closest('[data-theme-boot]')) return;
      event.stopPropagation();
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('arch-theme', next); } catch (e) {}
      dispatchEvent(new CustomEvent('arch-theme', { detail: next }));
    }, true);
    device.addEventListener('change', apply);
    addEventListener('arch-theme', function (event) { choice = event.detail; apply(); });
    addEventListener('storage', function (event) {
      if (event.key === 'arch-theme') { choice = event.newValue; apply(); }
    });
  } catch (e) {}
  try {
    var app = window.archDesktop || navigator.standalone ||
      matchMedia('(display-mode: standalone)').matches;
    var home = location.pathname === '/dashboard';
    var met = Date.now() - Number(sessionStorage.getItem('arch-met'));
    sessionStorage.removeItem('arch-met');
    if (/^\\?opened=[\\w-]+$/.test(location.search)) history.replaceState(null, '', location.pathname);
    if (home && met < 60000) {
      document.documentElement.style.setProperty('--met', -met + 'ms');
      var picture = JSON.parse(localStorage.getItem('arch-opening') || '{}').picture;
      if (/^data:image\\/webp;base64,[\\w+/=]+$/.test(picture))
        document.documentElement.style.setProperty('--opening-picture', 'url(' + picture + ')');
    } else met = 0;
    if (app && home && (met || !sessionStorage.getItem('arch-opened'))) {
      sessionStorage.setItem('arch-opened', '1');
      document.documentElement.setAttribute('data-opening', performance.now() - met);
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      className="h-full antialiased"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: theme bootstrap pre-hydration */}
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body className="min-h-full">
        {children}
        <PwaStatus />
        <SoftPress />
      </body>
    </html>
  );
}
