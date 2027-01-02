"use client";

import {
  BarChart3,
  ChevronRight,
  CreditCard,
  History,
  LogOut,
  Settings2,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { BrandMark } from "@/components/brand-mark";
import { PalPicture } from "@/components/pal/pal-picture";
import { SearchTrigger } from "@/components/search-trigger";
import { SoftIndicator, useTappedPath } from "@/components/soft-indicator";
import { ThemeToggle } from "@/components/theme-toggle";
import { clearNativeWidget } from "@/lib/native-shell";
import { clearAccountDataOnDevice } from "@/lib/offline/device";
import { PAL_SAVED_EVENT, type Pal, parsePal } from "@/lib/pal";
import { useFresh } from "@/lib/use-fresh";
import { cn } from "@/lib/utils";
import styles from "./navigation.module.css";

// Five destinations. "내 문제" lives inside 복습 as a tab, and grades are reached
// from the home links and the profile menu, so each tab maps to one daily job.
const NAV = [
  { href: "/dashboard", label: "홈" },
  { href: "/dashboard/study", label: "공부" },
  { href: "/dashboard/review", label: "복습" },
  { href: "/dashboard/calendar", label: "일정" },
  { href: "/dashboard/tools", label: "도구" },
] as const;

const SECTION_ALIASES: Record<string, readonly string[]> = {
  "/dashboard": ["/dashboard/today", "/dashboard/grades"],
  "/dashboard/review": ["/dashboard/quiz"],
  "/dashboard/tools": ["/dashboard/chat"],
};

export function isNavActive(pathname: string, href: string) {
  const matches = (base: string) =>
    base === "/dashboard"
      ? pathname === base
      : pathname === base || pathname.startsWith(`${base}/`);
  return (
    matches(href) ||
    (SECTION_ALIASES[href] ?? []).some(
      (alias) => pathname === alias || pathname.startsWith(`${alias}/`),
    )
  );
}

/** `activePath` lets static previews (landing captures) mark a tab without routing there. */
export function GlobalTopbar({ activePath, pal }: { activePath?: string; pal?: HomePal } = {}) {
  const routePath = usePathname();
  const pathname = activePath ?? routePath;
  const { path, onTap } = useTappedPath(pathname);
  const lit = NAV.findIndex(({ href }) => isNavActive(path, href));

  return (
    <header
      data-app-topbar=""
      className={cn(styles.topbar, "sticky top-0 z-40 hidden md:block")}
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <div className={styles.desktopInner}>
        <BrandLink pal={pal} />
        <nav aria-label="주 메뉴" className={styles.desktopNav}>
          {NAV.map(({ href, label }, index) => (
            <Link
              key={href}
              href={href}
              aria-current={isNavActive(pathname, href) ? "page" : undefined}
              data-soft-tab
              data-lit={index === lit || undefined}
              onClick={onTap(href)}
              className={styles.desktopTab}
            >
              {label}
            </Link>
          ))}
          <SoftIndicator index={lit} className={styles.desktopPill} />
        </nav>
        <div className={styles.actions}>
          <SearchTrigger variant="compact" />
          <ThemeToggle className={styles.themeControl} />
          <ProfileMenu />
        </div>
      </div>
    </header>
  );
}

/** The pal the page came with, shown until the first read of the day's face. */
export type HomePal = Pick<Pal, "tone" | "face">;

/** Home. It wears the student's own pal; the arch mark stands in where nobody is signed in. */
export function BrandLink({ pal: sent }: { pal?: HomePal }) {
  const pal = useProfile()?.pal ?? sent;
  return (
    <Link href="/dashboard" className={styles.brand}>
      {pal ? (
        <span aria-hidden data-home-pal className={styles.brandPal}>
          <PalPicture tone={pal.tone} face={pal.face} small />
        </span>
      ) : (
        <span aria-hidden className={styles.brandMark}>
          <BrandMark size={26} monochrome />
        </span>
      )}
      <span className={styles.wordmark}>arch</span>
      <span className={styles.brandSuffix}>campus</span>
    </Link>
  );
}

type Profile = {
  displayName: string | null;
  email: string | null;
  department: string | null;
  year: number | null;
  /** The face it has right now, which the day may have picked. */
  pal: Pick<Pal, "tone" | "face"> | null;
};

let reading: Promise<Profile | null> | null = null;
/** The desktop and the phone bar are both mounted and ask at the same moment: read once. */
function readProfile(): Promise<Profile | null> {
  if (reading) return reading;
  const mine: Promise<Profile | null> = fetch("/api/profile")
    .then((response) => (response.ok ? response.json() : null))
    .then((result) => {
      const found = result?.ok ? result.profile : null;
      return found ? { ...found, pal: found.pal ? parsePal(found.pal) : null } : null;
    })
    .catch(() => null)
    .finally(() => {
      if (reading === mine) reading = null;
    });
  reading = mine;
  return mine;
}

/**
 * The signed-in student. Read when the bar mounts, after a save, and again as the day goes on,
 * because the pal's face follows the day and the layout stays mounted across pages.
 */
function useProfile(): Profile | null {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [stale, setStale] = useState(0);
  const refresh = useCallback(() => setStale((n) => n + 1), []);
  useFresh(refresh);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `stale` asks for another read
  useEffect(() => {
    let gone = false;
    readProfile().then((found) => {
      if (found && !gone) setProfile(found);
    });
    const onSaved = () => {
      reading = null; // A read that began before the save would bring the old pal back.
      refresh();
    };
    window.addEventListener(PAL_SAVED_EVENT, onSaved);
    return () => {
      gone = true;
      window.removeEventListener(PAL_SAVED_EVENT, onSaved);
    };
  }, [stale, refresh]);
  return profile;
}

/** Desktop and mobile use the same account controls and keyboard behavior. */
export function ProfileMenu() {
  const pathname = usePathname();
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstLinkRef = useRef<HTMLAnchorElement>(null);
  const [openedOnPath, setOpenedOnPath] = useState<string | null>(null);
  const profile = useProfile();
  const open = openedOnPath === pathname;

  useEffect(() => {
    if (openedOnPath && openedOnPath !== pathname) setOpenedOnPath(null);
  }, [openedOnPath, pathname]);

  useEffect(() => {
    if (!open) return;
    firstLinkRef.current?.focus();
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpenedOnPath(null);
    }
    function onFocusIn(event: FocusEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpenedOnPath(null);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpenedOnPath(null);
      triggerRef.current?.focus();
    }
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);
    // A breakpoint change hides one bar. Do not leave its account panel open.
    const breakpoint = window.matchMedia("(min-width: 768px)");
    const close = () => setOpenedOnPath(null);
    breakpoint.addEventListener("change", close);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
      breakpoint.removeEventListener("change", close);
    };
  }, [open]);

  const name = profile?.displayName || profile?.email?.split("@")[0] || "내 계정";
  const sub = profile?.department
    ? `${profile.department}${profile.year ? ` ${profile.year}학년` : ""}`
    : profile?.email || "프로필과 서비스 설정";
  const initial = profile?.displayName?.slice(0, 1) || profile?.email?.slice(0, 1);

  return (
    <div ref={rootRef} className={styles.profile}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpenedOnPath(open ? null : pathname)}
        aria-label="내 계정"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={styles.profileTrigger}
      >
        <span aria-hidden className={styles.avatar}>
          {initial || <UserRound size={17} strokeWidth={1.8} />}
        </span>
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-modal="false"
          aria-label="계정 메뉴"
          className={styles.profilePanel}
        >
          <Link
            ref={firstLinkRef}
            href="/dashboard/profile"
            onClick={() => setOpenedOnPath(null)}
            className={cn(styles.profileHeader, styles.profileHeaderLink)}
          >
            {profile?.pal && (
              <span aria-hidden className={styles.palHeader}>
                <PalPicture tone={profile.pal.tone} face={profile.pal.face} small />
              </span>
            )}
            <span className="min-w-0">
              <span className={styles.profileName}>{name}</span>
              <span className={styles.profileMeta}>{sub}</span>
            </span>
          </Link>
          <div className={styles.profileLinks}>
            <Link
              href="/dashboard/settings"
              onClick={() => setOpenedOnPath(null)}
              className={styles.menuLink}
            >
              <Settings2 aria-hidden size={17} strokeWidth={1.7} />
              <span>프로필 및 설정</span>
              <ChevronRight aria-hidden size={15} className={styles.menuArrow} />
            </Link>
            <Link
              href="/dashboard/grades"
              onClick={() => setOpenedOnPath(null)}
              className={styles.menuLink}
            >
              <BarChart3 aria-hidden size={17} strokeWidth={1.7} />
              <span>성적과 학기 목표</span>
              <ChevronRight aria-hidden size={15} className={styles.menuArrow} />
            </Link>
            <Link href="/plans" onClick={() => setOpenedOnPath(null)} className={styles.menuLink}>
              <CreditCard aria-hidden size={17} strokeWidth={1.7} />
              <span>구독 및 설치</span>
              <ChevronRight aria-hidden size={15} className={styles.menuArrow} />
            </Link>
            <Link
              href="/dashboard/history"
              onClick={() => setOpenedOnPath(null)}
              className={styles.menuLink}
            >
              <History aria-hidden size={17} strokeWidth={1.7} />
              <span>활동 기록</span>
              <ChevronRight aria-hidden size={15} className={styles.menuArrow} />
            </Link>
          </div>
          <div className={styles.menuFooter}>
            <span>화면 테마</span>
            <ThemeToggle className={styles.themeControl} />
          </div>
          <form
            action="/auth/signout"
            method="post"
            className={styles.signout}
            onSubmit={() => {
              void clearAccountDataOnDevice();
              void clearNativeWidget();
            }}
          >
            <button type="submit" className={styles.menuLink}>
              <LogOut aria-hidden size={17} strokeWidth={1.7} />
              <span>로그아웃</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
