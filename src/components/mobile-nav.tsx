"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLink, type HomePal, isNavActive, ProfileMenu } from "@/components/global-topbar";
import { CalendarIcon, HomeIcon, ReviewIcon, StudyIcon, ToolsIcon } from "@/components/menu-icons";
import { SearchTrigger } from "@/components/search-trigger";
import { SoftIndicator, useTappedPath } from "@/components/soft-indicator";
import { cn } from "@/lib/utils";
import styles from "./navigation.module.css";

// Same five destinations as the desktop bar; 내 문제 is a tab inside 복습.
const NAV = [
  { href: "/dashboard", label: "홈", Icon: HomeIcon },
  { href: "/dashboard/study", label: "공부", Icon: StudyIcon },
  { href: "/dashboard/review", label: "복습", Icon: ReviewIcon },
  { href: "/dashboard/calendar", label: "일정", Icon: CalendarIcon },
  { href: "/dashboard/tools", label: "도구", Icon: ToolsIcon },
] as const;

export function MobileTopbar({ pal }: { pal?: HomePal } = {}) {
  return (
    <header
      data-app-topbar=""
      className={cn(styles.topbar, "sticky top-0 z-40 md:hidden")}
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <div className={styles.mobileInner}>
        <BrandLink pal={pal} />
        <div className={styles.actions}>
          <SearchTrigger variant="icon" />
          <ProfileMenu />
        </div>
      </div>
    </header>
  );
}

export function MobileTabBar() {
  const pathname = usePathname();
  const { path, onTap } = useTappedPath(pathname);
  const lit = NAV.findIndex(({ href }) => isNavActive(path, href));

  return (
    <>
      <div aria-hidden="true" className={cn(styles.mobileFoot, "z-20 md:hidden")} />
      <nav aria-label="주 메뉴" className={cn(styles.mobileTabBar, "z-30 md:hidden")}>
        <ul className={styles.mobileTabs}>
          {NAV.map(({ href, label, Icon }, index) => (
            <li key={href} className="min-w-0 flex-1" data-soft-tab>
              <Link
                href={href}
                className={styles.mobileTab}
                aria-current={isNavActive(pathname, href) ? "page" : undefined}
                data-lit={index === lit || undefined}
                onClick={onTap(href)}
              >
                <Icon />
                <span>{label}</span>
              </Link>
            </li>
          ))}
        </ul>
        <SoftIndicator index={lit} className={styles.mobilePill} />
      </nav>
    </>
  );
}
