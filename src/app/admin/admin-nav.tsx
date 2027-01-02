"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./admin.module.css";

const TABS = [
  { href: "/admin/usage", label: "사용량" },
  { href: "/admin/jobs", label: "작업" },
  { href: "/admin/incidents", label: "오류" },
  { href: "/admin/feedback", label: "피드백" },
  { href: "/admin/academic-calendars", label: "학사일정" },
] as const;

export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="관리자 메뉴" className={styles.tabs}>
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={pathname.startsWith(tab.href) ? "page" : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
