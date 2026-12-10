"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  type AssignmentSnapshot,
  type AssignmentSyncStatus,
  assignmentSyncLabels,
  loadAssignmentState,
  syncAssignmentState,
} from "@/app/dashboard/tools/assignment/assignment-storage";
import { SubmissionReviewForm } from "@/app/dashboard/tools/submission-review/review-form";
import { assignmentDraftIssues } from "@/lib/assignment-draft-review";
import {
  type AssignmentPart,
  type AssignmentSlide,
  assignmentFilename,
  downloadAssignment,
} from "@/lib/assignment-export";
import type { AssignmentSourceT } from "@/lib/assignment-workspace";
import { copyDraftText } from "@/lib/draft-clipboard";
import { keyedItems } from "@/lib/keyed-items";
import type { AssignmentTableT, WizardSourceReferenceT } from "@/lib/schemas";
import { createSourceLocator } from "@/lib/source-grounding";
import { WIZARD_DRAFT_NOTICE } from "@/lib/wizard-limits";

export type AssignmentEditor = {
  jobId: string;
  criteria: string;
  sources: AssignmentSourceT[];
  materialIds: string[];
};

type AssignmentEdits = { edits: Record<number, string>; partId?: number; version: number };

export function WizardReferences({
  references,
  assignment,
}: {
  references?: WizardSourceReferenceT[];
  assignment?: AssignmentEditor;
}) {
  if (!references?.length) return null;
  return (
    <details className="mt-3 rounded-xl bg-[var(--color-apple-pearl)] px-3 py-2">
      <summary className="cursor-pointer text-sm wght-560">원문 근거 {references.length}개</summary>
      <ul className="mt-2 space-y-3 text-sm">
        {keyedItems(references).map(({ item, key }) => (
          <li key={key}>
            <WizardReference item={item} assignment={assignment} />
          </li>
        ))}
      </ul>
    </details>
  );
}

function WizardReference({
  item,
  assignment,
}: {
  item: WizardSourceReferenceT;
  assignment?: AssignmentEditor;
}) {
  const [opened, setOpened] = useState(false);
  const source = assignment?.sources.find(({ id }) => id === item.materialId);
  const original = source?.originalPdf || assignment?.materialIds.includes(item.materialId ?? "");
  const label = `${item.title ?? item.sourceId}${item.page ? ` · ${item.page}쪽` : ""}`;
  const context =
    opened && source ? createSourceLocator(source.fullText)(item.quote)?.context : null;
  return (
    <>
      <p className="break-words wght-560">{label}</p>
      <blockquote className="mt-1 whitespace-pre-wrap break-words border-l pl-2 text-fg-muted">
        {item.quote}
      </blockquote>
      <div className="flex flex-wrap gap-x-3">
        {original && (
          <a
            className="inline-flex min-h-11 items-center text-sm wght-620 text-accent hover:underline"
            href={`/api/tools/assignment-source/${item.materialId}?page=${item.page ?? ""}`}
            target="_blank"
            rel="noreferrer"
          >
            원본 열기
          </a>
        )}
        {source && (
          <button
            type="button"
            className="min-h-11 text-sm text-accent hover:underline"
            aria-expanded={opened}
            onClick={() => setOpened(!opened)}
          >
            {opened ? "주변 문장 접기" : "주변 문장 보기"}
          </button>
        )}
      </div>
      {context && (
        <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-fg-muted">
          {context}
        </p>
      )}
    </>
  );
}

export function WizardReview({
  checks,
  notes,
}: {
  checks?: { requirement: string; action: string }[];
  notes?: string[];
}) {
  if (!checks?.length && !notes?.length) return null;
  return (
    <section className="rounded-[18px] bg-white p-7 sm:p-9">
      <h3 className="text-lg wght-620">제출 전 점검</h3>
      {checks?.length ? (
        <ul className="mt-3 space-y-3">
          {keyedItems(checks).map(({ item, key }) => (
            <li key={key} className="text-sm">
              <label className="flex cursor-pointer items-start gap-2">
                <input type="checkbox" className="mt-1" />
                <span>
                  <span className="block wght-620">{item.requirement}</span>
                  <span className="mt-1 block">{item.action}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      {notes?.length ? (
        <div className="mt-4 border-t border-[var(--color-apple-hairline)] pt-3 text-sm">
          <h4 className="wght-620">더 확인할 근거</h4>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {keyedItems(notes).map(({ item, key }) => (
              <li key={key}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

export function WizardDataTable({ table }: { table: AssignmentTableT }) {
  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--color-apple-hairline)]">
      <table className="w-full text-left text-sm">
        <caption className="px-3 py-2 text-left wght-620">{table.caption}</caption>
        <thead className="bg-[var(--color-apple-pearl)]">
          <tr>
            {keyedItems(table.headers).map(({ item: header, key }) => (
              <th key={key} scope="col" className="px-3 py-2">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {keyedItems(table.rows).map(({ item: row, key }) => (
            <tr key={key} className="border-t border-[var(--color-apple-hairline)]">
              {keyedItems(row).map(({ item: cell, key: cellKey }) => (
                <td key={cellKey} className="px-3 py-2">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WizardDraft({
  title,
  label,
  format,
  parts,
  guide = false,
  draftKey,
  syncId,
  syncOwnerId,
  assignment,
}: {
  assignment?: AssignmentEditor;
  title: string;
  label: string;
  guide?: boolean;
  draftKey?: string;
  /** Account copy id for edits outside an assignment workspace (see ownWordsSyncId). */
  syncId?: string;
  /** The account the editor was opened for; saves stop if the browser signs in as another. */
  syncOwnerId?: string;
} & ({ format: "docx"; parts: AssignmentPart[] } | { format: "pptx"; parts: AssignmentSlide[] })) {
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [lastPart, setLastPart] = useState<number>();
  const [status, setStatus] = useState("");
  const [exporting, setExporting] = useState(false);
  const [editSaveFailed, setEditSaveFailed] = useState(false);
  const [syncStatus, setSyncStatus] = useState<AssignmentSyncStatus>("waiting");
  const [loading, setLoading] = useState(Boolean(draftKey && (assignment || syncId)));
  const [checking, setChecking] = useState(false);
  const editorId = useId();
  const reviewRef = useRef<HTMLDivElement>(null);
  const pending = useRef<AssignmentSnapshot<AssignmentEdits> | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const version = useRef(0);
  // Server version this device last saw, and parts edited here since: a save merges them
  // into a newer account copy so edits of other parts on another device are kept.
  const baseVersion = useRef(0);
  const touched = useRef(new Set<number>());
  const jobId = assignment?.jobId ?? syncId;

  useEffect(() => {
    if (!draftKey) return;
    const key = draftKey;
    let cancelled = false;
    async function restore() {
      let local: AssignmentEdits = { edits: {}, version: 0 };
      try {
        const data = JSON.parse(localStorage.getItem(key) ?? "{}");
        if (data && typeof data === "object") {
          const candidate = data.edits ?? data;
          local = {
            edits: Object.fromEntries(
              Object.entries(candidate).filter(
                (entry): entry is [string, string] =>
                  /^\d+$/.test(entry[0]) && typeof entry[1] === "string",
              ),
            ),
            partId: typeof data.partId === "number" ? data.partId : undefined,
            version: Number.isSafeInteger(data.version) ? data.version : 0,
          };
        }
      } catch {
        setEditSaveFailed(true);
      }
      const remote = jobId
        ? await loadAssignmentState<AssignmentSnapshot<AssignmentEdits> | null>(
            "drafts",
            jobId,
            syncOwnerId,
          ).catch(() => undefined)
        : undefined;
      if (cancelled) return;
      const saved = remote && remote.version >= local.version ? remote.snapshot : local;
      version.current = saved.version;
      baseVersion.current = remote?.version ?? 0;
      touched.current = new Set();
      setEdits(saved.edits);
      setLastPart(saved.partId);
      if (remote && remote.snapshot === saved) {
        setSyncStatus("saved");
        try {
          localStorage.setItem(key, JSON.stringify(saved));
        } catch {
          // One copy is already stored in the account.
        }
      } else if (jobId && Object.keys(local.edits).length) {
        const syncedVersion = local.version || Date.now();
        version.current = syncedVersion;
        const item = {
          id: jobId,
          title: title.slice(0, 180),
          version: syncedVersion,
          snapshot: { ...local, version: syncedVersion },
        };
        pending.current = item;
        if (remote !== undefined) retry();
        else setSyncStatus("offline");
      }
      setLoading(false);
    }
    function retry() {
      const next = pending.current;
      if (next)
        void syncAssignmentState("drafts", next, syncOwnerId).then((result) => {
          if (!cancelled && pending.current === next) setSyncStatus(result);
        });
    }
    void restore();
    window.addEventListener("online", retry);
    window.addEventListener("pagehide", retry);
    return () => {
      cancelled = true;
      clearTimeout(saveTimer.current);
      if (pending.current) retry();
      window.removeEventListener("online", retry);
      window.removeEventListener("pagehide", retry);
    };
  }, [draftKey, jobId, title, syncOwnerId]);

  function edit(partId: number, text: string) {
    const next = { ...edits, [partId]: text };
    setEdits(next);
    setLastPart(partId);
    if (!draftKey) return;
    version.current = Math.max(Date.now(), version.current + 1);
    const snapshot = { edits: next, partId, version: version.current };
    try {
      localStorage.setItem(draftKey, JSON.stringify(snapshot));
      setEditSaveFailed(false);
    } catch {
      setEditSaveFailed(true);
    }
    if (!jobId) return;
    const item = { id: jobId, title: title.slice(0, 180), version: snapshot.version, snapshot };
    pending.current = item;
    setSyncStatus("saving");
    clearTimeout(saveTimer.current);
    touched.current.add(partId);
    saveTimer.current = setTimeout(() => void save(item), 600);
  }

  async function save(item: AssignmentSnapshot<AssignmentEdits> & { id: string }) {
    let next = item;
    const remote = await loadAssignmentState<AssignmentSnapshot<AssignmentEdits> | null>(
      "drafts",
      item.id,
      syncOwnerId,
    ).catch(() => undefined);
    if (pending.current !== item) return;
    if (remote && remote.version > baseVersion.current && remote.snapshot?.edits) {
      const mine = Object.fromEntries(
        [...touched.current].flatMap((id) =>
          typeof item.snapshot.edits[id] === "string" ? [[id, item.snapshot.edits[id]]] : [],
        ),
      );
      const merged = { ...remote.snapshot.edits, ...mine };
      const snapshot = { ...item.snapshot, edits: merged };
      next = { ...item, snapshot };
      pending.current = next;
      setEdits(merged);
      try {
        if (draftKey) localStorage.setItem(draftKey, JSON.stringify(snapshot));
      } catch {
        // The account copy below carries the merge.
      }
    }
    const result = await syncAssignmentState("drafts", next, syncOwnerId);
    if (result === "saved") baseVersion.current = next.version;
    if (pending.current === next) setSyncStatus(result);
  }

  function focusPart(id: number) {
    const input = document.getElementById(`${editorId}-${id}`);
    input?.focus();
    input?.scrollIntoView({ block: "center" });
  }

  const downloadLabel =
    format === "pptx"
      ? guide
        ? "PPTX 구성 다운로드"
        : "PPTX 초안 다운로드"
      : guide
        ? "Word 작성 가이드 다운로드"
        : "Word 초안 다운로드";
  const editedParts = parts.map((part) => ({ ...part, text: edits[part.id] ?? part.text }));
  const review = assignmentDraftIssues(editedParts);

  const documentText = [
    WIZARD_DRAFT_NOTICE,
    `# ${title}`,
    ...parts.map((part) =>
      [
        `## ${part.heading}`,
        (edits[part.id] ?? part.text)?.trim() || "[작성할 부분]",
        ...(part.table
          ? [
              part.table.caption,
              ...[part.table.headers, ...part.table.rows].map((row) => row.join(" | ")),
            ]
          : []),
        ...(part.references ?? []).map(
          (reference) =>
            `- [${reference.sourceId}] ${reference.title ?? "연결 자료"}${reference.page ? `, ${reference.page}쪽` : ""} — ${reference.quote}`,
        ),
      ].join("\n\n"),
    ),
    WIZARD_DRAFT_NOTICE,
  ].join("\n\n");

  const reviewDraft = {
    sections: editedParts.map(({ id, heading }) => ({ id, heading })),
    text: editedParts
      .map((part, index) => {
        const slidePoints = format === "pptx" ? parts[index].points : [];
        return [
          `=== Section ${part.id} ===`,
          part.heading,
          ...slidePoints,
          part.text,
          ...(part.table
            ? [
                part.table.caption,
                ...[part.table.headers, ...part.table.rows].map((row) => row.join(" | ")),
              ]
            : []),
        ]
          .filter(Boolean)
          .join("\n");
      })
      .join("\n\n"),
  };

  async function download() {
    setStatus("");
    setExporting(true);
    try {
      const blob =
        format === "pptx"
          ? await (await import("@/lib/assignment-pptx")).packPresentation(
              title,
              parts.map((part) => ({ ...part, text: edits[part.id] ?? part.text })),
            )
          : await (await import("@/lib/assignment-word")).packReport(title, editedParts);
      downloadAssignment(blob, assignmentFilename(title, format));
    } catch {
      setStatus("파일을 만들지 못했어요. 다시 시도하거나 수정본을 복사해 주세요.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="rounded-[18px] bg-white p-4 sm:p-9">
      <h3 className="text-lg wght-620">{label}</h3>
      <p className="mt-2 text-sm text-[var(--color-apple-muted)]">
        {format === "pptx"
          ? "아래에서 수정한 대본은 PPT의 발표자 노트에 들어가요."
          : "본문과 표를 Word에서 이어서 편집할 수 있어요."}
      </p>
      {!guide && (
        <section
          className="mt-4 rounded-xl border border-line bg-surface p-4 text-sm"
          aria-label="파일 저장 전 점검"
        >
          <p className="wght-620">파일 저장 전 점검</p>
          <p className="mt-1 text-fg-muted">
            {parts.length - review.missing.length}/{parts.length}개{" "}
            {format === "pptx" ? "대본" : "본문"} 작성 · 확인된 원문 근거 {review.sourceCount}개
          </p>
          {review.missing.length > 0 && (
            <p className="mt-2 break-words">작성할 부분 · {review.missing.join(", ")}</p>
          )}
          {review.unknownReferences.length > 0 && (
            <ul className="mt-2 space-y-1 text-[var(--color-urgent-strong)]">
              {review.unknownReferences.map(({ heading, ids }, index) => (
                <li key={`${heading}-${parts[index]?.id ?? index}`}>
                  {heading}의 인용 표시 {ids.join(", ")}에 연결된 원문이 없어요.
                </li>
              ))}
            </ul>
          )}
          {review.sourceCount === 0 && (
            <p className="mt-2 text-fg-muted">자료를 인용한 내용이 있다면 출처를 확인해 주세요.</p>
          )}
        </section>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={download}
          disabled={exporting || loading}
          className="min-h-11 rounded-full bg-accent px-5 py-2.5 text-sm wght-620 text-on-accent hover:opacity-90 disabled:opacity-50"
        >
          {exporting ? "파일 만드는 중…" : downloadLabel}
        </button>
        {assignment && (
          <button
            type="button"
            disabled={loading}
            className="min-h-11 rounded-lg border border-line-strong px-3 text-sm wght-620 text-accent hover:bg-surface"
            aria-expanded={checking}
            onClick={() => {
              setChecking(true);
              requestAnimationFrame(() => {
                reviewRef.current?.focus();
                reviewRef.current?.scrollIntoView({ block: "start" });
              });
            }}
          >
            이 초안 점검
          </button>
        )}
        {lastPart && (
          <button
            type="button"
            className="min-h-11 text-sm text-accent hover:underline"
            onClick={() => focusPart(lastPart)}
          >
            마지막 수정 위치
          </button>
        )}
        <span role="status" className="text-sm text-[var(--color-apple-muted)]">
          {status}
        </span>
      </div>
      <div className="mt-5 space-y-4">
        {parts.map((part, index) => (
          <div key={part.id}>
            <label className="block text-sm wght-560">
              {index + 1}. {part.heading}
              <textarea
                id={`${editorId}-${part.id}`}
                disabled={loading}
                rows={part.text ? 5 : 2}
                className="mt-1 block w-full rounded-xl border border-[var(--color-apple-hairline)] px-3 py-2 text-sm leading-relaxed wght-450 transition-colors focus:border-[var(--color-apple-action)] focus:shadow-[0_0_0_3px_var(--color-accent-soft)]"
                placeholder="내 표현으로 작성"
                value={edits[part.id] ?? part.text ?? ""}
                onChange={(event) => edit(part.id, event.currentTarget.value)}
              />
            </label>
            {part.table && <WizardDataTable table={part.table} />}
            <WizardReferences references={part.references} assignment={assignment} />
          </div>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {draftKey && (
          <span role="status" className="text-xs text-fg-muted">
            {loading
              ? "수정본을 불러오는 중"
              : editSaveFailed && syncStatus !== "saved"
                ? "이 기기에 수정본을 저장하지 못했어요."
                : assignmentSyncLabels[syncStatus] ||
                  (jobId ? "수정본은 자동 저장돼요." : "수정본은 이 기기에 자동 저장돼요.")}
          </span>
        )}
        <button
          type="button"
          className="min-h-11 rounded-lg border border-line-strong px-4 py-2 text-sm hover:bg-surface-strong"
          onClick={async () => {
            try {
              await copyDraftText(documentText);
              setStatus("수정본을 복사했어요.");
            } catch {
              setStatus("복사할 수 없어요. 다운로드로 저장해 주세요.");
            }
          }}
        >
          수정본 복사
        </button>
      </div>
      {checking && assignment && (
        <div ref={reviewRef} tabIndex={-1} className="mt-5 scroll-mt-24">
          <h4 className="mb-2 text-base wght-700">제출 전 내 초안 점검</h4>
          <SubmissionReviewForm
            initialCriteria={assignment.criteria}
            title={title}
            draft={reviewDraft}
            onEditSection={focusPart}
          />
        </div>
      )}
    </section>
  );
}
