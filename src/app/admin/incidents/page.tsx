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
import styles from "../admin.module.css";
import { AdminAutoRefresh } from "../auto-refresh";
import { toolLabel } from "../tool-labels";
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
type Filters = { source?: string; status?: string; job?: string; account?: string; page?: number };
const pageSize = 30;
const issueDraft = `https://github.com/0625yt/arch-campus/issues/new?${new URLSearchParams({
  title: "[운영 오류] ",
  body: "## 재현 절차\n가상 자료와 테스트 계정으로 재현해 주세요.\n\n## 기대 동작\n\n## 실제 동작\n\n## 검증 방법\n",
})}`;
const recoveryLabels = {
  queued: "복구를 기다리는 중이에요",
  running: "복구하는 중이에요",
  completed: "복구가 끝나 결과를 저장했어요",
  failed: "복구하지 못했어요. 원인을 확인해 주세요",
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
    <main className={styles.stack}>
      <header className={styles.head}>
        <div>
          <h1>운영 오류</h1>
          <p>자료 처리에 실패한 기록과 학생이 보낸 오류 제보</p>
        </div>
        <AdminAutoRefresh active={page === 1} />
      </header>
      {!mfaVerified && (
        <p
          className={`${styles.card} flex flex-wrap items-center justify-between gap-x-4 text-[15px]`}
        >
          원본 내려받기, 복구, 상태 바꾸기에는 2단계 인증이 필요해요.
          <Link href={adminSecuritySettings} className={styles.link}>
            보안 설정
          </Link>
        </p>
      )}

      <section aria-label="오류 검색 필터" className={`${styles.card} grid gap-3`}>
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
          <div className="flex flex-wrap gap-x-4">
            {job && (
              <Link
                href={href({ job: "" })}
                prefetch={false}
                scroll={false}
                className={styles.link}
              >
                작업 필터 지우기
              </Link>
            )}
            {account && (
              <Link
                href={href({ account: "" })}
                prefetch={false}
                scroll={false}
                className={styles.link}
              >
                계정 필터 지우기
              </Link>
            )}
          </div>
        )}
      </section>

      {error ? (
        <p role="alert" className={styles.alert}>
          오류 기록을 불러오지 못했어요. 잠시 뒤 다시 갱신해 주세요.
        </p>
      ) : incidents.length === 0 ? (
        <div className={styles.empty}>
          <p>
            {source || status || job || account
              ? "조건에 맞는 오류 기록이 없어요."
              : "기록된 운영 오류가 없어요."}
          </p>
          {(source || status || job || account) && (
            <Link href="/admin/incidents" prefetch={false} scroll={false} className={styles.link}>
              필터 초기화
            </Link>
          )}
        </div>
      ) : (
        <section aria-label="운영 오류 검색 결과" className="grid gap-3">
          <p className={styles.sub} aria-live="polite">
            {count == null
              ? `이 페이지 ${incidents.length}건`
              : `${count.toLocaleString("ko-KR")}건`}
          </p>
          <ul className="grid gap-3">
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
        <nav aria-label="오류 기록 페이지" className={styles.pages}>
          {page > 1 && (
            <Link href={href({ page: page - 1 })} prefetch={false} className={styles.plain}>
              이전
            </Link>
          )}
          <span>{page}페이지</span>
          {(data?.length ?? 0) > pageSize && (
            <Link href={href({ page: page + 1 })} prefetch={false} className={styles.plain}>
              다음
            </Link>
          )}
        </nav>
      )}
    </main>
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
    <nav aria-label={label} className="grid gap-1.5">
      <p className={styles.sub}>{label}</p>
      <div className={styles.chips}>
        {items.map((item) => (
          <Link
            key={item.value}
            href={href(item.value)}
            prefetch={false}
            scroll={false}
            aria-current={(selected ?? "") === item.value ? "true" : undefined}
            className={styles.chip}
          >
            {item.label}
          </Link>
        ))}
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
    <article className={`${styles.card} grid gap-3`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <p className={styles.facts}>
            <span>{sourceLabels[incident.source]}</span>
            <time dateTime={incident.occurred_at}>{time}</time>
          </p>
          <h2 className={`${styles.title} mt-0.5`}>
            {material || (incident.related_materials.length > 0 ? "여러 자료" : "자료 정보 없음")}
          </h2>
          {incident.filename && incident.filename !== material && (
            <p className={`${styles.sub} break-all`}>{incident.filename}</p>
          )}
          <p className={`${styles.facts} mt-1 break-all`}>
            {account?.display_name && <span>{account.display_name}</span>}
            {account?.email && <span>{account.email}</span>}
            {!account?.display_name && !account?.email && <span>{incident.owner_id}</span>}
          </p>
          <p className={styles.facts}>
            <span>{toolLabel(incident.tool)}</span>
            {incident.stage && <span>{jobStageLabel(incident.stage)}</span>}
            {incident.attempt !== null && <span>{incident.attempt}차 시도</span>}
          </p>
        </div>
        <IncidentStatus id={incident.id} status={incident.status} canEdit={mfaVerified} />
      </div>
      {incident.related_materials.length > 0 && (
        <p className={styles.well}>
          <b>관련 자료</b>
          {incident.related_materials.join("\n")}
        </p>
      )}
      {incident.error_message && (
        <p className={styles.well} data-bad>
          <b>오류 로그</b>
          {incident.error_message}
        </p>
      )}
      {incident.user_note && (
        <p className={styles.well}>
          <b>사용자 제보</b>
          {incident.user_note}
        </p>
      )}
      {files.length > 0 ? (
        <ul className={styles.files} aria-label="오류 원본 파일">
          {files.map((file) => (
            <li key={file.key}>
              <a
                href={
                  mfaVerified
                    ? `/api/admin/incidents/${incident.id}/files/${file.key}`
                    : adminSecuritySettings
                }
              >
                <span className="min-w-0 break-all">{file.filename}</span>
                <b>{mfaVerified ? "원본 내려받기" : "인증하고 내려받기"}</b>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.sub}>연결된 원본 파일이 없어요.</p>
      )}
      {recoveryState === "available" && mfaVerified && <IncidentRecovery id={incident.id} />}
      {recoveryState && recoveryState in recoveryLabels && (
        <p className={styles.title} role="status">
          {recoveryLabels[recoveryState as keyof typeof recoveryLabels]}
          {recoveryState === "running" && recovery?.checkpoint_stage
            ? ` (${jobStageLabel(recovery.checkpoint_stage)})`
            : ""}
        </p>
      )}
      <div className="-mb-2 flex flex-wrap gap-x-5">
        {incident.status !== "resolved" &&
          (recoveryState === "unavailable" || recoveryState === "failed") && (
            <a href={issueDraft} target="_blank" rel="noreferrer" className={styles.link}>
              GitHub 이슈 초안 열기
            </a>
          )}
        {incident.job_id && (
          <Link href={`/admin/incidents?job=${incident.job_id}`} className={styles.link}>
            이 작업의 다른 기록
          </Link>
        )}
        <Link href={`/admin/incidents?account=${incident.owner_id}`} className={styles.link}>
          이 계정의 다른 기록
        </Link>
      </div>
    </article>
  );
}
