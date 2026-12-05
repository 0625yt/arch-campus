import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DEV_FALLBACK_USER_ID, tryGetOwnerId } from "@/lib/auth";
import { isAdminUserId } from "@/lib/auth/admin";
import { adminSecuritySettings, hasAdminMfa } from "@/lib/auth/admin-assurance";
import { incidentSourceFiles } from "@/lib/data/incident-source-files";
import { jobStageLabel } from "@/lib/job-checkpoints";
import { incidentStatuses, incidentStatusLabels } from "@/lib/operation-incident";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/types";
import { AdminAutoRefresh } from "../auto-refresh";
import { IncidentRecovery } from "./incident-recovery";
import { IncidentStatus } from "./incident-status";

export const dynamic = "force-dynamic";

type Incident = Database["public"]["Tables"]["operation_incidents"]["Row"];
type Account = Pick<Database["public"]["Tables"]["profiles"]["Row"], "email" | "display_name">;
type Recovery = Database["public"]["Functions"]["get_incident_recovery_states"]["Returns"][number];

const sourceLabels: Record<Incident["source"], string> = {
  job_failure: "작업 오류 자동 기록",
  upload_failure: "업로드 오류 자동 기록",
  job_report: "작업 오류 제보",
  upload_report: "업로드 오류 제보",
};
const sourceFilters = [
  { value: "", label: "전체 유형" },
  { value: "job_failure", label: "작업 오류" },
  { value: "upload_failure", label: "업로드 오류" },
  { value: "job_report", label: "작업 제보" },
  { value: "upload_report", label: "업로드 제보" },
] as const;
const statusFilters = [
  { value: "", label: "전체 상태" },
  ...incidentStatuses.map((value) => ({ value, label: incidentStatusLabels[value] })),
];
const toolLabels: Record<string, string> = {
  summarize: "요약",
  quiz: "문제 생성",
  "material-upload": "파일 업로드",
  "syllabus-extract": "강의계획서 가져오기",
  "timetable-extract": "시간표 가져오기",
};
type Filters = { source?: string; status?: string; job?: string; account?: string; page?: number };
const pageSize = 30;
const issueDraft = `https://github.com/0625yt/arch-campus/issues/new?${new URLSearchParams({
  title: "[운영 오류] ",
  body: "## 재현 절차\n가상 자료와 테스트 계정으로 재현해 주세요.\n\n## 기대 동작\n\n## 실제 동작\n\n## 검증 방법\n",
})}`;
const recoveryLabels = {
  queued: "복구 대기 중",
  running: "복구 실행 중",
  completed: "복구 완료 · 결과 저장됨",
  failed: "복구 실패 · 원인 확인 필요",
};
const occurredAtFormat = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "Asia/Seoul",
});

export default async function AdminIncidentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    source?: string;
    status?: string;
    job?: string;
    account?: string;
    page?: string;
  }>;
}) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId || ownerId === DEV_FALLBACK_USER_ID || !isAdminUserId(ownerId)) notFound();
  const mfaVerified = await hasAdminMfa();

  const params = await searchParams;
  const source = z
    .enum(["automatic", "reports", "job_failure", "upload_failure", "job_report", "upload_report"])
    .safeParse(params.source).data;
  const status = z.enum(incidentStatuses).safeParse(params.status).data;
  const job = z.uuid().safeParse(params.job).data;
  const account = z.uuid().safeParse(params.account).data;
  const page = z.coerce.number().int().min(1).max(100_000).safeParse(params.page).data ?? 1;
  const offset = (page - 1) * pageSize;

  const admin = getAdminSupabase();
  let query = admin
    .from("operation_incidents")
    .select("*", { count: "exact" })
    .order("occurred_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + pageSize);
  if (source === "automatic") query = query.in("source", ["job_failure", "upload_failure"]);
  else if (source === "reports") query = query.in("source", ["job_report", "upload_report"]);
  else if (source) query = query.eq("source", source);
  if (status) query = query.eq("status", status);
  if (job) query = query.eq("job_id", job);
  if (account) query = query.eq("owner_id", account);

  const { data, error, count } = await query;
  const incidents = (data ?? []).slice(0, pageSize);
  const [profileResult, recoveryResult] = incidents.length
    ? await Promise.all([
        admin
          .from("profiles")
          .select("id, email, display_name")
          .in("id", [...new Set(incidents.map((incident) => incident.owner_id))]),
        admin.rpc("get_incident_recovery_states", {
          p_ids: incidents.map((incident) => incident.id),
        }),
      ])
    : [{ data: [] }, { data: [] }];
  const accounts = new Map((profileResult.data ?? []).map((profile) => [profile.id, profile]));
  const recoveries = new Map((recoveryResult.data ?? []).map((item) => [item.incident_id, item]));

  function href(changes: Filters) {
    const next = { source, status, job, account, ...changes };
    const query = new URLSearchParams();
    if (next.source) query.set("source", next.source);
    if (next.status) query.set("status", next.status);
    if (next.job) query.set("job", next.job);
    if (next.account) query.set("account", next.account);
    if (next.page && next.page > 1) query.set("page", String(next.page));
    return query.size > 0 ? `/admin/incidents?${query}` : "/admin/incidents";
  }
  const visibleSourceFilters =
    source === "automatic" || source === "reports"
      ? [
          ...sourceFilters,
          { value: source, label: source === "automatic" ? "자동 기록 전체" : "제보 전체" },
        ]
      : sourceFilters;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-fg">운영 오류</h1>
          <p className="mt-2 text-sm text-neutral-600">
            자료 처리 실패 이력과 사용자가 보낸 오류 제보를 확인합니다.
          </p>
        </div>
        <AdminAutoRefresh active={page === 1} />
      </header>
      {!mfaVerified && (
        <p className="rounded-lg border border-line bg-surface p-3 text-sm text-fg">
          원본 다운로드, 복구, 상태 변경에는 2단계 인증이 필요합니다.{" "}
          <Link
            href={adminSecuritySettings}
            className="font-semibold text-blue-700 hover:underline"
          >
            보안 설정
          </Link>
        </p>
      )}

      <section
        aria-label="오류 검색 필터"
        className="space-y-2 rounded-xl border border-line bg-surface p-3 sm:px-4"
      >
        <FilterGroup
          label="기록 유형"
          items={visibleSourceFilters}
          selected={source}
          href={(value) => href({ source: value })}
        />
        <FilterGroup
          label="처리 상태"
          items={statusFilters}
          selected={status}
          href={(value) => href({ status: value })}
        />
        {(job || account) && (
          <div className="flex flex-wrap gap-x-4 border-t border-line pt-1 text-sm font-medium text-blue-700">
            {job && (
              <Link
                href={href({ job: "" })}
                prefetch={false}
                scroll={false}
                className="inline-flex min-h-11 items-center hover:underline"
              >
                작업 필터 지우기
              </Link>
            )}
            {account && (
              <Link
                href={href({ account: "" })}
                prefetch={false}
                scroll={false}
                className="inline-flex min-h-11 items-center hover:underline"
              >
                계정 필터 지우기
              </Link>
            )}
          </div>
        )}
      </section>

      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
          오류 기록을 불러오지 못했어요. 잠시 뒤 다시 갱신해 주세요.
        </p>
      ) : incidents.length === 0 ? (
        <div className="rounded-xl border border-line p-5 text-sm text-neutral-600">
          <p>
            {source || status || job || account
              ? "조건에 맞는 오류 기록이 없어요."
              : "기록된 운영 오류가 없어요."}
          </p>
          {(source || status || job || account) && (
            <Link
              href="/admin/incidents"
              prefetch={false}
              scroll={false}
              className="inline-flex min-h-11 items-center font-medium text-blue-700 hover:underline"
            >
              필터 초기화
            </Link>
          )}
        </div>
      ) : (
        <section aria-label="운영 오류 검색 결과" className="space-y-3">
          <p className="text-sm font-medium tabular-nums text-neutral-600" aria-live="polite">
            {count == null
              ? `이 페이지 ${incidents.length}건`
              : `${count.toLocaleString("ko-KR")}건`}
          </p>
          <ul className="space-y-3">
            {incidents.map((incident) => (
              <li key={incident.id}>
                <IncidentCard
                  incident={incident}
                  account={accounts.get(incident.owner_id)}
                  recovery={recoveries.get(incident.id)}
                  mfaVerified={mfaVerified}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      {(page > 1 || (data?.length ?? 0) > pageSize) && (
        <nav
          aria-label="오류 기록 페이지"
          className="flex items-center justify-center gap-4 text-sm"
        >
          {page > 1 && (
            <Link
              href={href({ page: page - 1 })}
              prefetch={false}
              className="inline-flex min-h-11 items-center text-blue-700"
            >
              이전
            </Link>
          )}
          <span>{page}페이지</span>
          {(data?.length ?? 0) > pageSize && (
            <Link
              href={href({ page: page + 1 })}
              prefetch={false}
              className="inline-flex min-h-11 items-center text-blue-700"
            >
              다음
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}

function FilterGroup({
  label,
  items,
  selected,
  href,
}: {
  label: string;
  items: readonly { value: string; label: string }[];
  selected?: string;
  href: (value: string) => string;
}) {
  return (
    <nav aria-label={label} className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-3">
      <p className="pt-1 text-xs font-semibold text-neutral-600 sm:min-h-11 sm:w-16 sm:shrink-0 sm:content-center sm:pt-0">
        {label}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => {
          const active = (selected ?? "") === item.value;
          return (
            <Link
              key={item.value}
              href={href(item.value)}
              prefetch={false}
              scroll={false}
              aria-current={active ? "true" : undefined}
              className={`inline-flex min-h-11 items-center rounded-lg border px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${active ? "border-neutral-900 bg-neutral-900 text-white" : "border-line bg-white text-fg hover:bg-surface-strong"}`}
            >
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function IncidentCard({
  incident,
  account,
  recovery,
  mfaVerified,
}: {
  incident: Incident;
  account?: Account;
  recovery?: Recovery;
  mfaVerified: boolean;
}) {
  const material = incident.material_title || incident.filename;
  const time = occurredAtFormat.format(new Date(incident.occurred_at));
  const files = incidentSourceFiles(incident.owner_id, incident.source_files);
  const recoveryState = recovery?.recovery_state;

  return (
    <article className="min-w-0 rounded-2xl border border-line bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-600">
            <span className="font-semibold text-blue-700">{sourceLabels[incident.source]}</span>
            <time dateTime={incident.occurred_at}>{time}</time>
          </div>
          <h2 className="mt-1 break-words font-semibold text-fg">
            {material || (incident.related_materials.length > 0 ? "여러 자료" : "자료 정보 없음")}
          </h2>
          {incident.filename && incident.filename !== material && (
            <p className="mt-1 break-words text-sm text-neutral-600">{incident.filename}</p>
          )}
          <p className="mt-1 break-all text-sm text-neutral-700">
            {account?.display_name && account.email
              ? `${account.display_name} · ${account.email}`
              : (account?.email ?? account?.display_name ?? incident.owner_id)}
          </p>
        </div>
        <IncidentStatus id={incident.id} status={incident.status} canEdit={mfaVerified} />
      </div>
      {incident.related_materials.length > 0 && (
        <p className="mt-2 break-words text-sm text-neutral-700">
          관련 자료 · {incident.related_materials.join(" · ")}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-neutral-600">
        <span>{toolLabels[incident.tool] ?? incident.tool}</span>
        {incident.stage && <span>{jobStageLabel(incident.stage)}</span>}
        {incident.attempt !== null && <span>{incident.attempt}차 시도</span>}
      </div>
      {incident.error_message && (
        <div className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-900">
          <p className="mb-1 text-xs font-semibold">오류 로그</p>
          <p className="whitespace-pre-wrap break-words">{incident.error_message}</p>
        </div>
      )}
      {incident.user_note && (
        <div className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-surface p-3 text-sm text-fg">
          <p className="mb-1 text-xs font-semibold text-neutral-600">사용자 제보</p>
          {incident.user_note}
        </div>
      )}
      {files.length > 0 ? (
        <div className="mt-3 space-y-1.5">
          <p className="text-xs font-semibold text-neutral-600">원본 파일</p>
          <ul
            className="divide-y divide-line rounded-lg border border-line"
            aria-label="오류 원본 파일"
          >
            {files.map((file) => (
              <li key={file.key} className="min-w-0 max-w-full">
                <a
                  href={
                    mfaVerified
                      ? `/api/admin/incidents/${incident.id}/files/${file.key}`
                      : adminSecuritySettings
                  }
                  className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm text-fg hover:bg-surface"
                >
                  <span className="min-w-0 break-all">{file.filename}</span>
                  <span className="shrink-0 text-xs font-semibold text-blue-700">
                    {mfaVerified ? "원본 다운로드" : "인증 후 다운로드"}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mt-3 text-xs text-neutral-600">연결된 원본 파일 없음</p>
      )}
      {recoveryState === "available" && mfaVerified && <IncidentRecovery id={incident.id} />}
      {recoveryState && recoveryState in recoveryLabels && (
        <p className="mt-3 text-sm font-semibold text-fg" role="status">
          {recoveryLabels[recoveryState as keyof typeof recoveryLabels]}
          {recoveryState === "running" && recovery?.checkpoint_stage
            ? ` · ${jobStageLabel(recovery.checkpoint_stage)}`
            : ""}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-x-4 border-t border-line text-xs font-semibold text-blue-700">
        {incident.status !== "resolved" &&
          (recoveryState === "unavailable" || recoveryState === "failed") && (
            <a
              href={issueDraft}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center hover:underline"
            >
              GitHub 이슈 초안 열기
            </a>
          )}
        {incident.job_id && (
          <Link
            href={`/admin/incidents?job=${incident.job_id}`}
            className="inline-flex min-h-11 items-center hover:underline"
          >
            같은 작업의 오류·제보
          </Link>
        )}
        <Link
          href={`/admin/incidents?account=${incident.owner_id}`}
          className="inline-flex min-h-11 items-center hover:underline"
        >
          계정의 오류·제보
        </Link>
      </div>
    </article>
  );
}
