import { notFound } from "next/navigation";
import { tryGetOwnerId } from "@/lib/auth";
import { isAdminUserId } from "@/lib/auth/admin";
import { adminSecuritySettings, hasAdminMfa } from "@/lib/auth/admin-assurance";
import { listPendingCalendarSubmissions } from "@/lib/data/calendar-submissions";
import styles from "../admin.module.css";
import { ReviewButtons } from "./review-buttons";

export const dynamic = "force-dynamic";

export default async function AdminAcademicCalendarsPage() {
  const ownerId = await tryGetOwnerId();
  if (!isAdminUserId(ownerId)) notFound();
  const [mfaVerified, items] = await Promise.all([
    hasAdminMfa(),
    listPendingCalendarSubmissions().catch(() => null),
  ]);

  return (
    <main className={styles.stack}>
      <header className={styles.head}>
        <div>
          <h1>학사일정</h1>
          <p>학생이 올린 학교 일정을 확인하면 같은 학교 학생에게 보여요</p>
        </div>
      </header>
      {!mfaVerified && (
        <p
          className={`${styles.card} flex flex-wrap items-center justify-between gap-x-4 text-[15px]`}
        >
          승인하고 반려하려면 2단계 인증이 필요해요.
          <a href={adminSecuritySettings} className={styles.link}>
            보안 설정
          </a>
        </p>
      )}
      {items === null ? (
        <p role="alert" className={styles.alert}>
          제출 목록을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.
        </p>
      ) : items.length === 0 ? (
        <p className={styles.empty}>확인할 제출이 없어요.</p>
      ) : (
        <ul className="grid gap-3">
          {items.map((item) => (
            <li key={item.id} className={`${styles.card} grid gap-2`}>
              <h2 className={styles.title}>
                {item.school}, {item.year}학년도
              </h2>
              <p className={styles.facts}>
                <span>낸 사람 {item.submitters}명</span>
                <span>일정 {item.events.length}개</span>
                <span>
                  {item.firstDate} ~ {item.lastDate}
                </span>
                <span>{item.kind === "url" ? "주소" : "사진·PDF"}</span>
              </p>
              {item.sourceUrl && (
                <a
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${styles.link} break-all`}
                >
                  {item.sourceUrl}
                </a>
              )}
              <details>
                <summary className="min-h-11 cursor-pointer content-center text-[15px]">
                  일정 모두 보기
                </summary>
                <ul className="grid gap-1 text-[14px]">
                  {item.events.map((event) => (
                    <li key={`${event.start}|${event.end}|${event.title}`} className="break-words">
                      <span className="tabular-nums">
                        {event.start}
                        {event.end !== event.start && ` ~ ${event.end}`}
                      </span>{" "}
                      {event.title}
                    </li>
                  ))}
                </ul>
              </details>
              <ReviewButtons id={item.id} disabled={!mfaVerified} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
