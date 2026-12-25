import Link from "next/link";
import { redirect } from "next/navigation";
import { AppleEmptyState } from "@/components/apple-empty";
import { AppleShell } from "@/components/apple-shell";
import { PageHeader } from "@/components/page-header";
import plain from "@/components/plain.module.css";
import { tryGetOwnerId } from "@/lib/auth";
import { type Activity, getRecentActivities } from "@/lib/data/activity";
import { kstParts } from "@/lib/kst";

export const dynamic = "force-dynamic";

export default async function HistoryPage() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const activities = await getRecentActivities({ ownerId, limit: 50 });

  return (
    <div>
      <AppleShell>
        <Header />
        {activities.length === 0 ? (
          <Empty className="mt-10 fade-up fade-up-1 sm:mt-14" />
        ) : (
          <ActivityList activities={activities} className="mt-10 fade-up fade-up-2 sm:mt-14" />
        )}
      </AppleShell>
    </div>
  );
}

function Header() {
  return (
    <header className="fade-up">
      <PageHeader title="기록" description="올리고, 만들고, 푼 것이 시간순으로 쌓여요" />
    </header>
  );
}

function Empty({ className }: { className?: string }) {
  return (
    <div className={className}>
      <AppleEmptyState
        size="md"
        title="아직 활동 기록이 없어요"
        sub="자료를 올리고 요약이나 문제를 만들면 여기에 쌓여요"
        ctaPrimary={{ href: "/dashboard/study", label: "공부하러 가기", tone: "action" }}
      />
    </div>
  );
}

function ActivityList({ activities, className }: { activities: Activity[]; className?: string }) {
  const byDate = new Map<string, Activity[]>();
  for (const a of activities) {
    const day = a.createdAt.slice(0, 10);
    const list = byDate.get(day) ?? [];
    list.push(a);
    byDate.set(day, list);
  }
  const days = Array.from(byDate.keys()).sort((a, b) => (a > b ? -1 : 1));

  return (
    <section className={className}>
      <div className="flex flex-col gap-10">
        {days.map((day) => (
          <div key={day}>
            <h2 className={plain.title}>{formatDayLabel(day)}</h2>
            <ul className={plain.rows}>
              {byDate.get(day)!.map((a) => (
                <li key={a.id}>
                  <Link href={a.href} className={plain.row}>
                    <span className="min-w-0">
                      <span className={plain.name}>{a.title}</span>
                      <span className={plain.sub}>
                        {a.kindLabel}
                        {a.detail && `, ${a.detail}`}
                      </span>
                    </span>
                    <span className={`${plain.value} tabular-nums`}>{formatTime(a.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function formatDayLabel(day: string): string {
  const today = isoDay(new Date());
  if (day === today) return "오늘";
  // 24h 전 시각의 KST 날짜.
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  if (day === isoDay(yesterday)) return "어제";
  // day는 YYYY-MM-DD (KST). KST 자정 시각으로 명시 파싱.
  const d = new Date(`${day}T00:00:00+09:00`);
  if (!Number.isFinite(d.getTime())) return day;
  const { month, day: dd } = kstParts(d);
  return `${month}월 ${dd}일`;
}

function isoDay(d: Date): string {
  // Vercel UTC 서버에서 getFullYear/getMonth가 KST 자정 직전 어긋남 → KST 기준.
  const { year, month, day } = kstParts(d);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  // UTC ISO → KST 시각.
  const kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const hh = String(kst.getUTCHours()).padStart(2, "0");
  const mm = String(kst.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}
