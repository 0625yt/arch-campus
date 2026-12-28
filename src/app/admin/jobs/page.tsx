import Link from "next/link";
import { notFound } from "next/navigation";
import { tryGetOwnerId } from "@/lib/auth";
import { isAdminUserId } from "@/lib/auth/admin";
import { listJobFailureRates } from "@/lib/data/job-failures";
import {
  jobStageLabel,
  lastProcessingCheckpoint,
  parseJobCheckpoints,
} from "@/lib/job-checkpoints";
import { keyedItems } from "@/lib/keyed-items";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";
import styles from "../admin.module.css";
import { AdminAutoRefresh } from "../auto-refresh";
import { toolLabel } from "../tool-labels";

export const dynamic = "force-dynamic";

type JobRow = Database["public"]["Tables"]["jobs"]["Row"];
const STATUSES = ["all", "pending", "running", "error", "done", "cancelled"] as const;
const STATUS_TONE = {
  pending: "wait",
  running: "run",
  done: "good",
  error: "bad",
  cancelled: undefined,
} as const;

export default async function AdminJobsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; tool?: string }>;
}) {
  const ownerId = await tryGetOwnerId();
  if (!isAdminUserId(ownerId)) notFound();
  const params = await searchParams;
  const status = STATUSES.includes(params.status as (typeof STATUSES)[number])
    ? (params.status as (typeof STATUSES)[number])
    : "all";
  const tool = params.tool?.trim().slice(0, 80) ?? "";
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const admin = getAdminSupabase();

  let query = admin
    .from("jobs")
    .select("*")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(200);
  if (status !== "all") query = query.eq("status", status);
  if (tool) query = query.eq("tool", tool);

  const [{ data: rows, error }, { data: summaryRows }, failures] = await Promise.all([
    query,
    admin
      .from("jobs")
      .select("status, retry_count, started_at, finished_at")
      .gte("created_at", since)
      .limit(5000),
    listJobFailureRates().catch(() => null),
  ]);

  if (error) {
    return (
      <div role="alert" className={styles.alert}>
        작업 기록을 불러오지 못했어요: {error.message}
      </div>
    );
  }

  const summary = summarize(summaryRows ?? []);
  const tools = Array.from(new Set((rows ?? []).map((row) => row.tool))).sort();

  return (
    <main className={styles.stack}>
      <header className={styles.head}>
        <div>
          <h1>백그라운드 작업</h1>
          <p>최근 7일 동안 실패한 단계와 자동 재시도 결과</p>
        </div>
        <AdminAutoRefresh />
      </header>

      <dl className={styles.metrics}>
        <Metric label="전체" value={summary.total} detail="최근 7일" />
        <Metric label="진행 중" value={summary.active} detail="대기 포함" />
        <Metric label="실패" value={summary.failed} detail="원인 확인 필요" />
        <Metric
          label="자동 복구"
          value={summary.retried}
          detail={`완료 평균 ${formatDuration(summary.averageDurationMs)}`}
        />
      </dl>

      <section aria-labelledby="failure-rates">
        <h2 id="failure-rates" className={styles.heading}>
          기능별 실패율
        </h2>
        <p className={styles.sub}>최근 30일 동안 끝난 작업, 학생이 취소한 건 빼고 세요.</p>
        {failures === null ? (
          <p role="alert" className={`${styles.alert} mt-3`}>
            실패율을 불러오지 못했어요.
          </p>
        ) : failures.length === 0 ? (
          <p className={`${styles.empty} mt-3`}>끝난 작업이 없어요.</p>
        ) : (
          <ul className={`${styles.list} mt-3`}>
            {failures.map((item) => (
              <li key={item.tool} className="flex flex-wrap justify-between gap-2 py-3">
                <span className={styles.title}>{toolLabel(item.tool)}</span>
                <span className={styles.facts}>
                  <span>실패 {((item.failed / item.finished) * 100).toFixed(1)}%</span>
                  <span>
                    {item.finished.toLocaleString()}건 중 {item.failed.toLocaleString()}건
                  </span>
                  <span>다시 시도 {item.retried.toLocaleString()}건</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="작업 필터" className={`${styles.card} grid gap-3`}>
        <nav aria-label="상태" className={styles.chips}>
          {STATUSES.map((item) => (
            <Link
              key={item}
              href={jobFilterHref(item, tool)}
              aria-current={status === item ? "true" : undefined}
              className={styles.chip}
            >
              {statusLabel(item)}
            </Link>
          ))}
        </nav>
        {(tools.length > 0 || tool) && (
          <form className="flex items-end gap-2" action="/admin/jobs">
            {status !== "all" && <input type="hidden" name="status" value={status} />}
            <label className={`${styles.field} flex-1 sm:max-w-xs`}>
              도구
              <select name="tool" defaultValue={tool}>
                <option value="">모든 도구</option>
                {tools.map((item) => (
                  <option key={item} value={item}>
                    {toolLabel(item)}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={styles.stone}>
              적용
            </button>
          </form>
        )}
      </section>

      {(rows ?? []).length === 0 ? (
        <p className={styles.empty}>조건에 맞는 작업이 없어요.</p>
      ) : (
        <ul className={styles.list} aria-label="작업 목록">
          {(rows ?? []).map((job) => (
            <JobRowItem key={job.id} job={job} />
          ))}
        </ul>
      )}
      <p className={styles.sub}>
        최대 200건을 보여 줘요. 사용자 ID와 오류는 운영 점검에 필요한 만큼만 나와요.
      </p>
    </main>
  );
}

function JobRowItem({ job }: { job: JobRow }) {
  const history = parseJobCheckpoints(job.checkpoint_history);
  const interrupted =
    job.status === "error" ? lastProcessingCheckpoint(job.checkpoint_history) : null;
  const stage = interrupted?.stage ?? job.checkpoint_stage;
  const progress = interrupted?.progress ?? job.checkpoint_progress;
  const failed = job.status === "error";
  return (
    <li className={styles.row} data-cols="job">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <span className={styles.badge} data-tone={STATUS_TONE[job.status]}>
            {statusLabel(job.status)}
          </span>
          <span className={styles.title}>{toolLabel(job.tool)}</span>
        </p>
        <p className={`${styles.facts} mt-1`}>
          <time dateTime={job.created_at}>{formatDate(job.created_at)}</time>
          <span>걸린 시간 {formatDuration(durationMs(job))}</span>
          {job.retry_count > 0 && <span>재시도 {job.retry_count}번</span>}
          <span>계정 {job.owner_id.slice(0, 8)}</span>
        </p>
      </div>
      <div className="min-w-0">
        <p className="flex justify-between gap-2 text-[14px]">
          <span>{jobStageLabel(stage)}</span>
          <span className="tabular-nums">{progress}%</span>
        </p>
        <div className={`${styles.progress} mt-1.5`} data-bad={failed || undefined}>
          <div style={{ width: `${progress}%` }} />
        </div>
        {job.checkpoint_message && !failed && (
          <p className={`${styles.sub} mt-1.5`}>{job.checkpoint_message}</p>
        )}
        {history.length > 0 && (
          <details className={styles.sub}>
            <summary className="flex min-h-11 cursor-pointer items-center">
              단계 이력 {history.length}개
            </summary>
            <ol className="grid gap-1 pb-2">
              {keyedItems(history).map(({ item, key }) => (
                <li key={key} className="flex justify-between gap-2">
                  <span>{jobStageLabel(item.stage)}</span>
                  <time dateTime={item.at} className="tabular-nums">
                    {formatDate(item.at)}
                  </time>
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
      {failed || job.retry_count > 0 ? (
        <Link href={`/admin/incidents?job=${job.id}`} className={styles.link}>
          오류 이력 보기
        </Link>
      ) : null}
    </li>
  );
}

function Metric({ label, value, detail }: { label: string; value: number; detail: string }) {
  return (
    <div className={styles.metric}>
      <dt>{label}</dt>
      <dd>{value.toLocaleString()}</dd>
      <dd>{detail}</dd>
    </div>
  );
}

function summarize(
  rows: Array<Pick<JobRow, "status" | "retry_count" | "started_at" | "finished_at">>,
) {
  const completedDurations = rows
    .filter((row) => row.status === "done")
    .map(durationMs)
    .filter((value): value is number => value !== null);
  return {
    total: rows.length,
    active: rows.filter((row) => row.status === "pending" || row.status === "running").length,
    failed: rows.filter((row) => row.status === "error").length,
    retried: rows.filter((row) => row.retry_count > 0).length,
    averageDurationMs:
      completedDurations.length > 0
        ? completedDurations.reduce((sum, value) => sum + value, 0) / completedDurations.length
        : null,
  };
}

function durationMs(row: Pick<JobRow, "started_at" | "finished_at">): number | null {
  if (!row.started_at) return null;
  const end = row.finished_at ? Date.parse(row.finished_at) : Date.now();
  const start = Date.parse(row.started_at);
  return Number.isFinite(end - start) ? Math.max(0, end - start) : null;
}

function formatDuration(ms: number | null): string {
  if (ms === null) return "없음";
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}초`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}분 ${seconds % 60}초`;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function statusLabel(status: string): string {
  return (
    {
      all: "전체",
      pending: "대기",
      running: "진행",
      done: "완료",
      error: "실패",
      cancelled: "취소",
    }[status] ?? status
  );
}

function jobFilterHref(status: string, tool: string): string {
  const params = new URLSearchParams();
  if (status !== "all") params.set("status", status);
  if (tool) params.set("tool", tool);
  const query = params.toString();
  return query ? `/admin/jobs?${query}` : "/admin/jobs";
}
