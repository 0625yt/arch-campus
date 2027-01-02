import { ChevronRight, Download } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppleShell } from "@/components/apple-shell";
import { PageHeader } from "@/components/page-header";
import { PalPicture } from "@/components/pal/pal-picture";
import styles from "@/components/plain.module.css";
import { DEV_FALLBACK_USER_ID, tryGetOwnerId } from "@/lib/auth";
import { isAdminUserId } from "@/lib/auth/admin";
import { getMonthlyAiUsage } from "@/lib/data/ai-usage";
import { getLectureMinutesUsage } from "@/lib/data/lecture-recordings";
import { getPal, getPalDay } from "@/lib/data/pal";
import { getProfile } from "@/lib/data/profile";
import { localChatGptEnabled } from "@/lib/local-chatgpt";
import { DEFAULT_PAL, palFace } from "@/lib/pal";
import { getPlanUsage, planLimitsEnforced } from "@/lib/plan-quota";
import { profileName } from "../profile/load";
import { AiConnections } from "./ai-connections";
import { DesktopAi } from "./desktop-ai";
import { LocalChatGptSettings } from "./local-chatgpt-settings";
import { OfflineSettings } from "./offline-settings";
import { PlanUsage } from "./plan-usage";
import { PushSettings } from "./push-settings";
import { ThemeSettings } from "./theme-settings";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const [usage, profile, stored, day, planUsage] = await Promise.all([
    getMonthlyAiUsage({ ownerId }).catch(() => null),
    getProfile(ownerId),
    getPal(ownerId),
    getPalDay(ownerId),
    planLimitsEnforced() ? loadPlanUsage(ownerId) : null,
  ]);
  const pal = stored ?? DEFAULT_PAL;

  return (
    <AppleShell width="narrow">
      <PageHeader className="fade-up" title="설정" description="사용량, 연결한 AI, 알림, 계정" />

      <Link href="/dashboard/profile" className={`${styles.row} mt-5`}>
        <span className="flex min-w-0 items-center gap-3">
          <PalPicture tone={pal.tone} face={palFace(pal, day)} small className="w-14 flex-none" />
          <span className="min-w-0">
            <span className={styles.name}>{profileName(profile)}</span>
            <span className={styles.sub}>내 프로필, 몽글이 꾸미기</span>
          </span>
        </span>
        <ChevronRight aria-hidden size={20} />
      </Link>

      {ownerId !== DEV_FALLBACK_USER_ID && isAdminUserId(ownerId) && (
        <Link href="/admin/usage" className={`${styles.button} mt-5`}>
          관리자 사용량과 비용 <ChevronRight size={15} aria-hidden />
        </Link>
      )}

      <section className="mt-8 fade-up fade-up-2">
        {usage ? (
          <>
            <h2 className={styles.lead}>{usage.periodLabel} AI 학습 도구</h2>
            <p className={styles.count}>
              {usage.calls}
              <small>번 썼어요</small>
            </p>
            {usage.usagePercent !== null && (
              <div
                role="progressbar"
                aria-label="이번 달 AI 사용량"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(usage.usagePercent)}
                className={styles.meter}
                data-large
                data-full={usage.limitReached || undefined}
              >
                <span style={{ width: `${Math.min(100, usage.usagePercent)}%` }} />
              </div>
            )}
            <p className={styles.note}>
              {usage.limitReached
                ? "이번 달 한도를 다 썼어요. 매달 1일에 다시 채워져요."
                : usage.usagePercent !== null
                  ? `이번 달 한도의 ${Math.round(usage.usagePercent)}%를 썼어요. 매달 1일에 다시 채워져요.`
                  : planUsage
                    ? "남은 횟수는 아래 요금제 한도에서 볼 수 있어요."
                    : planLimitsEnforced()
                      ? "남은 한도를 불러오지 못했어요. 새로고침해서 다시 확인해 주세요."
                      : "베타 기간에는 요금제의 월 한도를 적용하지 않아요."}
            </p>
            {usage.breakdown.length > 0 && (
              <ul className={styles.rows}>
                {usage.breakdown.slice(0, 6).map((item) => (
                  <li key={item.tool} className={styles.row}>
                    <span className={styles.name}>{item.label}</span>
                    <span className={styles.value}>{item.calls}번</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            <h2 className={styles.title}>AI 학습 도구 사용량</h2>
            <p className={styles.lead}>
              사용량을 불러오지 못했어요. 잠시 후 새로고침해서 다시 확인해 주세요.
            </p>
          </>
        )}
      </section>

      {planUsage && <PlanUsage {...planUsage} />}
      <DesktopAi />
      <AiConnections />
      {localChatGptEnabled() && <LocalChatGptSettings ownerId={ownerId} />}
      <PushSettings />
      <OfflineSettings ownerId={ownerId} />
      <ThemeSettings />

      <section className={`${styles.section} fade-up fade-up-3`}>
        <h2 className={styles.title}>계정과 데이터</h2>
        <ul className={styles.rows}>
          <li>
            <Link href="/dashboard/settings/security" className={styles.row}>
              <span>
                <span className={styles.name}>로그인 및 보안</span>
                <span className={styles.sub}>인증 앱, 전체 로그아웃, 계정 삭제</span>
              </span>
              <ChevronRight aria-hidden size={20} />
            </Link>
          </li>
          <li>
            <Link href="/api/export/calendar" download className={styles.row}>
              <span>
                <span className={styles.name}>캘린더 내보내기</span>
                <span className={styles.sub}>Google, Apple 캘린더에서 여는 ICS 파일</span>
              </span>
              <Download aria-hidden size={19} />
            </Link>
          </li>
          <li>
            <Link href="/api/export/archive" download className={styles.row}>
              <span>
                <span className={styles.name}>내 데이터 받기</span>
                <span className={styles.sub}>과목, 성적, 일정, 문제, 복습 기록 JSON</span>
              </span>
              <Download aria-hidden size={19} />
            </Link>
          </li>
        </ul>
      </section>
    </AppleShell>
  );
}

async function loadPlanUsage(ownerId: string) {
  try {
    const [{ account, rows }, minutes] = await Promise.all([
      getPlanUsage(ownerId),
      getLectureMinutesUsage(ownerId),
    ]);
    return {
      plan: account.plan,
      resetsAt: account.resetsAt,
      items: [
        ...rows.map(({ meter, ...row }) => ({ key: meter, ...row })),
        ...(minutes.limitMinutes > 0
          ? [
              {
                key: "lecture",
                label: "녹음 받아쓰기",
                used: minutes.usedMinutes,
                limit: minutes.limitMinutes,
                unit: "분",
              },
            ]
          : []),
      ],
    };
  } catch {
    return null;
  }
}
