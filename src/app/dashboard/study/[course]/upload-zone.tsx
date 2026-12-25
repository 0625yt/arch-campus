"use client";

import { CloudUpload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type DragEvent, useEffect, useRef, useState } from "react";
import { AiSourceToggle } from "@/components/ai-source-toggle";
import { Modal } from "@/components/modal";
import { OperationReport } from "@/components/operation-report";
import { pingSidebarCourses } from "@/components/sidebar";
import { type RailStep, StepRail } from "@/components/step-rail";
import { SummaryScopePicker } from "@/components/summary-scope-picker";
import { clientErrorMessage } from "@/lib/client-error";
import { addOptimisticJob, pingActiveJobs, removeOptimisticJob } from "@/lib/hooks/use-active-jobs";
import { keyedItems } from "@/lib/keyed-items";
import { startOwnAiTask } from "@/lib/own-ai/tasks";
import { useOwnAi } from "@/lib/own-ai/use-own-ai";
import type { StudyPeriod } from "@/lib/study-period";
import type { SummaryScope } from "@/lib/summary-scope";
import { finalizeUploadedMaterial } from "@/lib/upload-finalization";
import { validateMaterialUpload } from "@/lib/upload-policy";
import { cn } from "@/lib/utils";

type Phase = "idle" | "uploading" | "done" | "error";
type MaterialType = "lecture" | "exam";
/** 파일 2개 이상일 때 사용자가 고름. 1개면 항상 separate(=N=1). */
type MergeMode = "separate" | "merge";

interface UploadJobs {
  summarize?: { id: string };
}

interface UploadedItem {
  filename: string;
  materialId: string;
}

interface MaterialSource {
  storagePath: string;
  filename: string;
  mimeType?: string;
  materialId: string;
}
interface UploadTask {
  filename: string;
  retryable: boolean;
  run: () => Promise<string>;
}
interface FailedItem extends UploadTask {
  reason: string;
}
function uploadFailureReason(error: unknown): string {
  if (
    error instanceof TypeError ||
    (error instanceof Error && /Failed to fetch|NetworkError|Load failed/i.test(error.message))
  )
    return "파일을 보내는 중 연결이 끊겼어요. 연결을 확인하고 다시 시도해 주세요.";
  return clientErrorMessage(error, "파일을 올리지 못했어요. 다시 선택해 주세요.");
}

/**
 * 형식 동질성 — 모두 PDF면 진짜 PDF merge, 모두 비-PDF면 텍스트 concat, 섞이면 불가.
 * 서버의 detectMergeMode와 같은 규칙. UI 가드 + 서버 422 fallback 양쪽 작동.
 */
function detectCompatibility(files: File[]): "pdf" | "text-concat" | "incompatible" {
  if (files.length === 0) return "incompatible";
  const mimes = files.map((f) => f.type || guessMimeFromName(f.name));
  if (mimes.every((m) => m === "application/pdf")) return "pdf";
  if (mimes.some((m) => m === "application/pdf")) return "incompatible";
  return "text-concat";
}

/** 브라우저가 file.type을 비워 보내는 경우 확장자로 추정. */
function guessMimeFromName(name: string): string {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf") return "application/pdf";
  if (ext === "docx")
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (ext === "pptx")
    return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  if (ext === "xlsx" || ext === "xlsm")
    return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (["png", "webp", "gif", "heic"].includes(ext)) return `image/${ext}`;
  if (ext === "txt") return "text/plain";
  if (ext === "md") return "text/markdown";
  if (ext === "hwpx" || ext === "hwp") return "application/x-hwp";
  return "application/octet-stream";
}

/**
 * 자료 업로드 zone — 다중 파일 지원.
 *
 * 동작:
 *   1) 드래그·클릭으로 1개 이상 파일 선택
 *   2) 모달 1회로 모든 파일의 자료 종류 일괄 결정 (기본 강의자료)
 *   3) 순차 업로드 (병렬은 Storage·rate limit 부담)
 *      - 각 파일마다: signed URL → PUT → finalize → optimistic job
 *   4) 진행 상황: "N개 중 K번째 / 파일명"
 *   5) 끝나면 성공 N건 + 실패 M건 카드. 성공 1건이면 "자료 보기", N건이면 강의로 이동.
 *
 * 안전:
 *   - 한 파일 실패해도 나머지 진행
 *   - optimistic job dock에 파일마다 별개 카드 (사용자가 어느게 끝났는지 인지)
 *   - 모달 취소 = 전부 취소
 */
export function UploadZone({
  courseId,
  period,
}: {
  /** null: a first upload before any course exists; the material lands in 과목 미분류. */
  courseId: string | null;
  period?: StudyPeriod;
}) {
  // The finalize APIs take an optional uuid, so "no course" is sent as a missing field.
  const courseField = courseId ?? undefined;
  const courseRoute = courseId ?? "unassigned";
  const router = useRouter();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const inputRef = useRef<HTMLInputElement>(null);
  const zoneRef = useRef<HTMLLabelElement>(null);
  useEffect(() => {
    if (window.location.hash !== "#upload-zone") return;
    let frame = 0;
    const restoreUploadAnchor = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          if (window.location.hash === "#upload-zone")
            zoneRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
        });
      });
    };
    // The target may finish streaming after the browser's first hash lookup.
    restoreUploadAnchor();
    window.addEventListener("pageshow", restoreUploadAnchor);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pageshow", restoreUploadAnchor);
    };
  }, []);
  const [over, setOver] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [currentName, setCurrentName] = useState<string | null>(null);
  const [uploaded, setUploaded] = useState<UploadedItem[]>([]);
  const [failed, setFailed] = useState<FailedItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [retryNotice, setRetryNotice] = useState<string | null>(null);
  // 파일 선택 후 자료 종류를 묻는 단계. N개 파일이 함께 같은 종류로.
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [pickedType, setPickedType] = useState<MaterialType>("lecture");
  // 2개 이상 선택 시 사용자가 고름. 기본 "각각 등록" — 안전한 기본값.
  const [mergeMode, setMergeMode] = useState<MergeMode>("separate");
  // 첫 요약 한 줄 요청 — 자료 안에서 무엇을 강조할지. 자료 밖 생성은 서버 가드(120자 + 프롬프트)가 거부.
  // 모달에서 입력 → finalize/finalize-merged의 intentNote로 전달 → 첫 요약부터 반영.
  const [intentNote, setIntentNote] = useState("");
  const [summaryScope, setSummaryScope] = useState<SummaryScope>("full");
  const ownAi = useOwnAi();

  /** The student's own AI writes the summary once our server has read the file. */
  function queueOwnSummary(
    materialId: string,
    title: string,
    jobs: UploadJobs | undefined,
    note: string,
    scope: SummaryScope,
  ) {
    void startOwnAiTask({
      kind: "summary",
      materialId,
      title,
      courseId,
      body: { materialId, styles: [], intentNote: note, summaryScope: scope },
      waitForJobId: jobs?.summarize?.id,
    });
  }

  /**
   * 한 파일 업로드 — 성공이면 materialId 반환, 실패면 throw.
   * 호출자(uploadAll)가 try/catch로 한 파일 실패를 batch에 기록.
   */
  async function uploadOne(
    file: File,
    type: MaterialType,
    note: string,
    scope: SummaryScope,
    own: boolean,
    attempt: { source?: MaterialSource },
  ): Promise<string> {
    if (attempt.source) return registerUploadedFile(attempt.source, type, note, scope, own);
    const invalid = validateMaterialUpload(file);
    if (invalid) throw new Error(invalid);
    // 1) signed URL 발급
    const urlRes = await fetch("/api/materials/upload-url", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ filename: file.name, size: file.size }),
    });
    const urlBody = (await urlRes.json().catch(() => null)) as
      | { ok: true; signedUrl: string; storagePath: string; materialId: string; token: string }
      | { ok: false; error: string }
      | null;
    if (!urlRes.ok || !urlBody || urlBody.ok === false) {
      const msg =
        (urlBody && urlBody.ok === false && urlBody.error) ||
        `URL 발급 실패 (HTTP ${urlRes.status})`;
      throw new Error(msg);
    }

    // 2) Storage에 직접 PUT — Vercel 함수 본문 한도(4.5MB) 우회.
    const optimisticId = `optimistic-${urlBody.materialId}`;
    addOptimisticJob({
      id: optimisticId,
      tool: "upload",
      toolLabel: "올리는 중",
      status: "running",
      materialId: urlBody.materialId,
      materialTitle: file.name,
      courseId,
      createdAt: new Date().toISOString(),
      startedAt: new Date().toISOString(),
    });
    try {
      const putRes = await fetch(urlBody.signedUrl, {
        method: "PUT",
        headers: {
          "content-type": file.type || "application/octet-stream",
          "x-upsert": "false",
        },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(`파일 업로드 실패 (HTTP ${putRes.status})`);
      }

      attempt.source = {
        storagePath: urlBody.storagePath,
        filename: file.name,
        mimeType: file.type || undefined,
        materialId: urlBody.materialId,
      };
      return await registerUploadedFile(attempt.source, type, note, scope, own);
    } catch (error) {
      removeOptimisticJob(optimisticId);
      throw error;
    }
  }

  async function registerUploadedFile(
    source: MaterialSource,
    type: MaterialType,
    note: string,
    scope: SummaryScope,
    own: boolean,
  ) {
    const response = await finalizeUploadedMaterial(
      "/api/materials/finalize",
      {
        ...source,
        courseId: courseField,
        type,
        studyPeriod: courseId ? period : undefined,
        intentNote: note || undefined,
        summaryScope: scope,
        ...(own ? { ownAiSummary: true } : {}),
      },
      setRetryNotice,
    );
    const body = (await response.json().catch(() => null)) as
      | { ok: true; materialId: string; jobs?: UploadJobs }
      | { ok: false; error: string }
      | null;
    if (!response.ok || !body?.ok) {
      throw new Error(body?.ok === false ? body.error : `등록 실패 (HTTP ${response.status})`);
    }
    if (own) queueOwnSummary(body.materialId, source.filename, body.jobs, note, scope);
    return body.materialId;
  }

  /**
   * 멀티 파일을 하나의 자료로 합쳐 등록.
   *
   * 흐름:
   *   1) 모든 파일을 Storage에 PUT (upload-url + PUT N번)
   *   2) /api/materials/finalize-merged 한 번 호출 (sources 배열)
   *   3) 서버가 다운로드·merge·잡 큐잉까지 처리
   *
   * 진행 UI는 "N개 중 K번째 올리는 중" + 마지막에 "합치는 중…".
   * 실패 시: 서버가 "incompatible" 반환하면 자동으로 separate 폴백 호출.
   */
  async function uploadMerged(
    files: File[],
    type: MaterialType,
    note: string,
    scope: SummaryScope,
    own: boolean,
  ): Promise<void> {
    setPhase("uploading");
    setErrorMsg(null);
    setUploaded([]);
    setFailed([]);
    setTotalCount(files.length);

    const sources: Array<{
      storagePath: string;
      filename: string;
      mimeType: string;
      materialId: string;
    }> = [];
    const optimisticIds: string[] = [];

    // 1) 각 파일 Storage PUT. 첫 요청에 전체 크기를 보내 저장 공간이 모자라면 아무것도 올리기 전에 멈춘다.
    // PDF끼리 합치면 원본을 둔 채 합본을 하나 더 저장하므로 두 배로 센다.
    const allPdf = files.every((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
    const batchSize = files.reduce((total, f) => total + f.size, 0) * (allPdf ? 2 : 1);
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setCurrentIndex(i + 1);
      setCurrentName(file.name);
      try {
        const invalid = validateMaterialUpload(file);
        if (invalid) throw new Error(invalid);
        const urlRes = await fetch("/api/materials/upload-url", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            filename: file.name,
            size: file.size,
            ...(i === 0 ? { batchSize } : {}),
          }),
        });
        const urlBody = (await urlRes.json().catch(() => null)) as
          | { ok: true; signedUrl: string; storagePath: string; materialId: string; token: string }
          | { ok: false; error: string }
          | null;
        if (!urlRes.ok || !urlBody || urlBody.ok === false) {
          throw new Error(
            (urlBody && urlBody.ok === false && urlBody.error) ||
              `URL 발급 실패 (HTTP ${urlRes.status})`,
          );
        }
        const putRes = await fetch(urlBody.signedUrl, {
          method: "PUT",
          headers: {
            "content-type": file.type || "application/octet-stream",
            "x-upsert": "false",
          },
          body: file,
        });
        if (!putRes.ok) throw new Error(`파일 업로드 실패 (HTTP ${putRes.status})`);

        sources.push({
          storagePath: urlBody.storagePath,
          filename: file.name,
          mimeType: file.type || guessMimeFromName(file.name),
          materialId: urlBody.materialId,
        });
      } catch (e) {
        // 한 파일이라도 PUT 실패하면 merge 불가 — 전체 fail
        setErrorMsg(`${file.name} 업로드 실패: ${uploadFailureReason(e)}`);
        setPhase("error");
        return;
      }
    }

    if (sources.length < 2) {
      setErrorMsg("합치려면 2개 이상 파일이 필요해요");
      setPhase("error");
      return;
    }

    // 2) primary = 첫 파일. dock에 합쳐진 자료 하나로 표시.
    const primary = sources[0];
    const optimisticId = `optimistic-${primary.materialId}`;
    optimisticIds.push(optimisticId);
    addOptimisticJob({
      id: optimisticId,
      tool: "upload",
      toolLabel: "합치는 중",
      status: "running",
      materialId: primary.materialId,
      materialTitle: `${primary.filename} 외 ${sources.length - 1}개`,
      courseId,
      createdAt: new Date().toISOString(),
      startedAt: new Date().toISOString(),
    });

    setCurrentIndex(files.length);
    setCurrentName(`${primary.filename} 외 ${files.length - 1}개`);

    try {
      // 3) finalize-merged 호출
      const mergeRes = await finalizeUploadedMaterial(
        "/api/materials/finalize-merged",
        {
          materialId: primary.materialId,
          sources: sources.map((s) => ({
            storagePath: s.storagePath,
            filename: s.filename,
            mimeType: s.mimeType,
          })),
          courseId: courseField,
          studyPeriod: courseId ? period : undefined,
          type,
          intentNote: note || undefined,
          summaryScope: scope,
          ...(own ? { ownAiSummary: true } : {}),
        },
        setRetryNotice,
      );
      const mergeBody = (await mergeRes.json().catch(() => null)) as
        | {
            ok: true;
            materialId: string;
            mergeMode: "pdf" | "text-concat";
            mergedCount: number;
            jobs?: UploadJobs;
          }
        | { ok: false; error: string; reason?: string }
        | null;

      if (!mergeRes.ok || !mergeBody || mergeBody.ok === false) {
        for (const id of optimisticIds) removeOptimisticJob(id);

        // 서버가 "형식 섞임"으로 거부하면 → separate 폴백 자동 호출 (이미 업로드된 파일들로)
        if (mergeBody && "reason" in mergeBody && mergeBody.reason === "incompatible") {
          setErrorMsg(null);
          await runUploadTasks(
            sources.map((source) => ({
              filename: source.filename,
              retryable: true,
              run: () => registerUploadedFile(source, type, note, scope, own),
            })),
          );
          return;
        }

        setErrorMsg(
          (mergeBody && mergeBody.ok === false && mergeBody.error) ||
            `합치기 실패 (HTTP ${mergeRes.status})`,
        );
        setPhase("error");
        return;
      }

      if (own)
        queueOwnSummary(
          mergeBody.materialId,
          `${primary.filename} 외 ${sources.length - 1}개`,
          mergeBody.jobs,
          note,
          scope,
        );
      pingActiveJobs();
      pingSidebarCourses();
      // The 과목 미분류 page lists uploads from the server; show the new ones at once.
      if (!courseId) router.refresh();
      setUploaded([
        {
          filename: `${primary.filename} 외 ${sources.length - 1}개`,
          materialId: mergeBody.materialId,
        },
      ]);
      setFailed([]);
      setPhase("done");
    } catch (error) {
      for (const id of optimisticIds) removeOptimisticJob(id);
      setErrorMsg(
        error instanceof Error
          ? `파일을 합치지 못했어요. ${clientErrorMessage(error, "다시 시도해 주세요.")}`
          : "연결이 끊겼어요. 다시 시도해 주세요.",
      );
      setPhase("error");
    }
  }

  function uploadAll(
    files: File[],
    type: MaterialType,
    note: string,
    scope: SummaryScope,
    own: boolean,
  ) {
    return runUploadTasks(
      files.map((file) => {
        // Finalize retries reuse the first Storage path and material ID.
        const attempt: { source?: MaterialSource } = {};
        return {
          filename: file.name,
          retryable: !validateMaterialUpload(file),
          run: () => uploadOne(file, type, note, scope, own, attempt),
        };
      }),
    );
  }

  async function runUploadTasks(
    tasks: UploadTask[],
    previousUploads: UploadedItem[] = [],
    skippedFailures: FailedItem[] = [],
  ) {
    setPhase("uploading");
    setErrorMsg(null);
    setUploaded(previousUploads);
    setFailed(skippedFailures);
    setTotalCount(tasks.length);

    const okList: UploadedItem[] = [...previousUploads];
    const failList: FailedItem[] = [...skippedFailures];
    for (const [index, task] of tasks.entries()) {
      setCurrentIndex(index + 1);
      setCurrentName(task.filename);
      try {
        okList.push({ filename: task.filename, materialId: await task.run() });
      } catch (error) {
        failList.push({ ...task, reason: uploadFailureReason(error) });
      }
    }

    setUploaded(okList);
    setFailed(failList);
    if (okList.length > previousUploads.length) {
      pingActiveJobs();
      pingSidebarCourses();
      // The 과목 미분류 page lists uploads from the server; show the new ones at once.
      if (!courseId) router.refresh();
    }
    if (okList.length === 0) {
      setErrorMsg(failList[0]?.reason ?? "모두 실패했어요");
      setPhase("error");
    } else {
      setPhase("done");
    }
  }

  const busy = phase === "uploading";
  const retryableFiles = failed.filter((item) => item.retryable);

  function retryFailedFiles() {
    if (busy || !retryableFiles.length) return;
    void runUploadTasks(
      retryableFiles,
      uploaded,
      failed.filter((item) => !item.retryable),
    );
  }

  function onDragOver(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    if (busy) return;
    setOver(true);
  }
  function onDragLeave() {
    setOver(false);
  }
  function onDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setOver(false);
    if (busy) return;
    const dropped = Array.from(e.dataTransfer.files ?? []);
    if (dropped.length > 0) askTypeThenUpload(dropped);
  }

  // 파일 선택 직후 자료 종류를 먼저 묻는다 — N개 파일 모두 같은 종류로 일괄 적용.
  // 2개 이상이면 모드 선택지도 같이 등장 (기본 "각각 등록").
  function askTypeThenUpload(files: File[]) {
    setPickedType("lecture");
    setMergeMode("separate");
    setIntentNote("");
    setSummaryScope("full");
    setPendingFiles(files);
  }

  function confirmType() {
    if (pendingFiles.length === 0) return;
    const files = pendingFiles;
    const type = pickedType;
    const mode = mergeMode;
    const note = type === "exam" ? "" : intentNote.trim();
    const scope = type === "exam" ? "full" : summaryScope;
    const own = type !== "exam" && ownAi.active;
    setPendingFiles([]);
    if (files.length > 1 && mode === "merge") {
      void uploadMerged(files, type, note, scope, own);
    } else {
      void uploadAll(files, type, note, scope, own);
    }
  }

  function cancelType() {
    setPendingFiles([]);
    setIntentNote("");
    if (inputRef.current) inputRef.current.value = "";
  }

  function resetForNextUpload() {
    setPhase("idle");
    setCurrentName(null);
    setCurrentIndex(0);
    setTotalCount(0);
    setUploaded([]);
    setFailed([]);
    setErrorMsg(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  // 모달 안내 — 1개면 "이 자료", N개면 "N개 자료"
  const modalTitle =
    pendingFiles.length === 1 ? "자료 올리기" : `자료 ${pendingFiles.length}개 올리기`;
  const modalDescription =
    pendingFiles.length === 1
      ? pendingFiles[0]?.name
      : `${pendingFiles[0]?.name} 외 ${pendingFiles.length - 1}개`;

  const uploadRail = (now: number): RailStep[] =>
    ["파일", "종류", "정리 방식", "올리기"].map((label, i) => ({
      label,
      state: i < now ? "done" : i === now ? "now" : "todo",
    }));

  return (
    <>
      <label
        ref={zoneRef}
        id="upload-zone"
        htmlFor="upload"
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        aria-busy={busy}
        className={cn(
          "relative flex min-h-[84px] scroll-mt-24 sm:min-h-[176px] cursor-pointer flex-col items-center justify-center rounded-[22px] border-[1.5px] border-dashed px-4 py-4 sm:px-5 sm:py-6 text-center transition-colors focus-within:ring-2 focus-within:ring-[var(--color-accent)]",
          busy && "cursor-wait opacity-90",
          over
            ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)]"
            : "border-[color-mix(in_srgb,var(--color-accent)_45%,transparent)] bg-transparent hover:bg-[var(--color-accent-soft)]",
        )}
      >
        <input
          ref={inputRef}
          id="upload"
          type="file"
          multiple
          accept=".pdf,.pptx,.docx,.xlsx,.xlsm,.txt,.md,.jpg,.jpeg,.png,.webp,.gif,.heic,.hwp,.hwpx"
          disabled={busy || !ready}
          className="sr-only"
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? []);
            // 동일 파일로 재시도해도 change가 다시 발생하도록 선택 값을 비운다.
            e.target.value = "";
            if (picked.length > 0) askTypeThenUpload(picked);
          }}
        />

        {busy ? (
          <>
            <StepRail steps={uploadRail(3)} className="mb-5 w-full max-w-[420px]" />
            <span
              aria-hidden
              className="h-9 w-9 animate-spin rounded-full border-2 border-[var(--color-apple-hairline)] border-t-[var(--color-apple-action)]"
            />
            <p
              className="mt-4 text-[15px] wght-560 text-[var(--color-apple-ink)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              {currentName}
            </p>
            <p
              className="mt-1.5 text-[13px] wght-450 text-[var(--color-apple-muted)]"
              style={{ letterSpacing: "-0.022em" }}
            >
              {totalCount > 1 ? `${totalCount}개 중 ${currentIndex}번째 올리는 중…` : "올리는 중…"}
            </p>
            {retryNotice && (
              <p role="status" className="mt-2 text-[13px] text-[var(--color-apple-muted)]">
                {retryNotice}
              </p>
            )}
          </>
        ) : phase === "done" ? (
          <>
            <StepRail steps={uploadRail(4)} className="mb-5 w-full max-w-[420px]" />
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#e8f4ec] text-[var(--color-apple-action,#26a065)]">
              ✓
            </span>
            <p
              className="mt-4 text-[15px] wght-560 text-[var(--color-apple-ink)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              {uploaded.length === 1 ? uploaded[0].filename : `자료 ${uploaded.length}개 올렸어요`}
              {failed.length > 0 && (
                <span className="ml-1.5 text-[12px] wght-450 text-[var(--color-urgent-strong)]">
                  · {failed.length}개 실패
                </span>
              )}
            </p>
            <p
              className="mt-1.5 max-w-[420px] text-[13px] wght-450 text-[var(--color-apple-muted)]"
              style={{ letterSpacing: "-0.022em" }}
            >
              {uploaded.length === 1
                ? "요약을 시작했어요. 끝나면 자료 페이지에서 연습문제도 만들지 물어볼게요."
                : `${uploaded.length}개 자료 요약이 동시에 시작됐어요. 끝나는 대로 자료 페이지에서 확인할 수 있어요.`}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {uploaded.length === 1 ? (
                <Link
                  href={`/dashboard/study/${courseRoute}/${uploaded[0].materialId}`}
                  onClick={(e) => e.stopPropagation()}
                  className="rounded-[8px] border border-[var(--color-apple-hairline)] bg-white px-3 py-1.5 text-[12px] wght-560 text-[var(--color-apple-ink)] hover:border-[var(--color-apple-action)] hover:text-[var(--color-apple-action)]"
                  style={{ letterSpacing: "-0.012em" }}
                >
                  자료 보기 →
                </Link>
              ) : (
                <Link
                  href={`/dashboard/study/${courseRoute}`}
                  onClick={(e) => e.stopPropagation()}
                  className="rounded-[8px] border border-[var(--color-apple-hairline)] bg-white px-3 py-1.5 text-[12px] wght-560 text-[var(--color-apple-ink)] hover:border-[var(--color-apple-action)] hover:text-[var(--color-apple-action)]"
                  style={{ letterSpacing: "-0.012em" }}
                >
                  {courseId ? "강의로 돌아가기 →" : "자료 목록 보기 →"}
                </Link>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  resetForNextUpload();
                  inputRef.current?.click();
                }}
                className="rounded-full bg-accent px-3 py-1.5 text-[12px] wght-560 text-on-accent hover:opacity-90"
                style={{ letterSpacing: "-0.012em" }}
              >
                다른 자료 더 올리기
              </button>
            </div>
          </>
        ) : phase === "error" ? (
          <>
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#fde8eb] text-[var(--color-apple-danger,#c44)]">
              !
            </span>
            <p
              className="mt-4 text-[15px] wght-560 text-[var(--color-apple-ink)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              업로드 실패
            </p>
            <p
              className="mt-1.5 max-w-[420px] text-[13px] wght-450 text-[var(--color-apple-muted)]"
              style={{ letterSpacing: "-0.022em" }}
            >
              {errorMsg ?? "다시 시도해 주세요"}
            </p>
            <p
              className="mt-3 text-[11px] wght-450 text-[var(--color-apple-muted)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              클릭하면 다시 선택할 수 있어요
            </p>
          </>
        ) : (
          <>
            {/* Phones: one compact row (icon + text) instead of a tall drop target, and no
                "drag" wording since there is nothing to drag on a touch screen. */}
            <span className="flex w-full items-center gap-3.5 text-left sm:flex-col sm:gap-0 sm:text-center">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--color-accent-soft)] text-[var(--color-accent)] sm:h-[52px] sm:w-[52px] sm:rounded-[18px]">
                <CloudUpload size={22} strokeWidth={1.8} />
              </span>
              <span className="min-w-0 sm:mt-3">
                <span className="block text-[16px] wght-600 text-fg">
                  <span className="sm:hidden">파일 고르기</span>
                  <span className="hidden sm:inline">끌어다 놓거나 눌러서 고르기</span>
                </span>
                <span className="mt-0.5 block break-keep text-[13px] text-fg-muted sm:mt-1">
                  PDF, PPT, Word, 엑셀, 사진. 여러 개를 한 번에 올려도 돼요
                </span>
              </span>
            </span>
            <p className="mt-2 hidden text-[12px] text-fg-muted sm:block">
              파일당 60MB까지, 자료는 나만 볼 수 있어요. HWP는 변환 방법을 알려 드려요
            </p>
          </>
        )}
      </label>

      {!busy && failed.length > 0 && (
        <div className="mt-3 rounded-xl border border-line bg-surface p-4">
          <ul className="space-y-2 text-sm text-[var(--color-urgent-strong)]">
            {keyedItems(failed).map(({ item, key }) => (
              <li key={key} className="space-y-1">
                <span className="block break-all wght-560">{item.filename}</span>
                <span className="block break-words">{item.reason}</span>
                <OperationReport
                  context={{ source: "upload", filename: item.filename, error: item.reason }}
                />
              </li>
            ))}
          </ul>
          {retryableFiles.length > 0 && (
            <button
              type="button"
              onClick={retryFailedFiles}
              className="mt-3 min-h-11 rounded-lg border border-line px-3 text-sm wght-560 text-fg hover:bg-surface-strong"
            >
              실패한 파일 {retryableFiles.length}개 다시 올리기
            </button>
          )}
        </div>
      )}

      {phase === "error" && failed.length === 0 && errorMsg && (
        <div className="mt-3">
          <OperationReport
            context={{ source: "upload", filename: currentName ?? undefined, error: errorMsg }}
          />
        </div>
      )}

      <Modal
        open={pendingFiles.length > 0}
        onClose={cancelType}
        title={modalTitle}
        description={modalDescription}
        size="sm"
        initialFocus="dialog"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={cancelType}
              className="min-h-11 rounded-full px-4 text-[13px] wght-450 text-[var(--color-apple-muted)] hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)]"
            >
              취소
            </button>
            <button
              type="button"
              onClick={confirmType}
              disabled={pickedType !== "exam" && ownAi.checking}
              className="min-h-11 rounded-full bg-accent px-4 text-[13px] wght-560 text-on-accent transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {pendingFiles.length > 1
                ? mergeMode === "merge" && detectCompatibility(pendingFiles) !== "incompatible"
                  ? `${pendingFiles.length}개 합치기`
                  : `${pendingFiles.length}개 올리기`
                : "올리기"}
            </button>
          </div>
        }
      >
        <div>
          <div className="mb-6">
            <StepRail
              steps={uploadRail(pickedType === "exam" ? 1 : 2).map((step, i) =>
                pickedType === "exam" && i === 2
                  ? { ...step, state: "done", sub: "필요 없음" }
                  : step,
              )}
            />
          </div>
          {pendingFiles.length > 1 && (
            <p className="mb-3 text-[13px] leading-[1.6] text-fg-muted">
              {pendingFiles.length}개 자료 모두 같은 종류로 등록돼요.
            </p>
          )}

          {pendingFiles.length > 1 && (
            <ul className="mt-3 space-y-0.5 text-[11.5px] wght-450 text-[var(--color-apple-muted)]/85">
              {keyedItems(pendingFiles.slice(0, 5)).map(({ item: f, key: contentKey0 }) => (
                <li key={contentKey0} className="truncate">
                  · {f.name}
                </li>
              ))}
              {pendingFiles.length > 5 && <li>· 외 {pendingFiles.length - 5}개 더</li>}
            </ul>
          )}

          <h4 className="text-[15px] wght-600 text-fg">어떤 자료인가요?</h4>
          <ul className="mt-2 grid grid-cols-2 gap-2">
            {(
              [
                { value: "lecture", label: "강의자료", subtitle: "요약 뒤 문제 만들지 물어봐요" },
                { value: "exam", label: "기출문제", subtitle: "문제와 정답을 그대로 뽑아요" },
              ] as Array<{ value: MaterialType; label: string; subtitle: string }>
            ).map(({ value, label, subtitle }) => {
              const active = pickedType === value;
              return (
                <li key={value} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setPickedType(value)}
                    aria-pressed={active}
                    className={cn(
                      "flex h-full w-full flex-col items-start gap-0.5 rounded-[16px] border px-3.5 py-3 text-left transition-colors",
                      active
                        ? "border-[var(--color-accent)] bg-[var(--color-accent-soft)] shadow-[inset_0_0_0_1px_var(--color-accent)]"
                        : "border-line hover:bg-surface-strong",
                    )}
                  >
                    <span className="text-[15px] wght-600 text-fg">{label}</span>
                    <span className="text-[13px] leading-[1.4] text-fg-muted">{subtitle}</span>
                  </button>
                </li>
              );
            })}
          </ul>

          {pendingFiles.length > 1 &&
            (() => {
              const compat = detectCompatibility(pendingFiles);
              const canMerge = compat !== "incompatible";
              const mergeHint =
                compat === "pdf"
                  ? "PDF 페이지가 순서대로 이어진 1개 자료로 합쳐져요."
                  : compat === "text-concat"
                    ? "본문 텍스트가 파일별 헤더와 함께 합쳐져요."
                    : "PDF와 다른 형식은 한 자료로 합칠 수 없어요. '각각 등록'만 가능해요.";
              return (
                <div className="mt-6">
                  <h4 className="text-[11px] wght-700 tabular-nums text-[var(--color-apple-muted)]">
                    등록 방식
                  </h4>
                  <ul className="mt-2.5 -mx-1 flex flex-wrap gap-x-1 gap-y-2">
                    {[
                      {
                        value: "separate" as const,
                        label: "각각 자료로",
                        subtitle: `${pendingFiles.length}개 분리`,
                        disabled: false,
                      },
                      {
                        value: "merge" as const,
                        label: "하나로 합치기",
                        subtitle: compat === "pdf" ? "PDF 페이지 이어붙임" : "본문 텍스트 합침",
                        disabled: !canMerge,
                      },
                    ].map(({ value, label, subtitle, disabled }) => {
                      const active = mergeMode === value && !disabled;
                      return (
                        <li key={value}>
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              if (!disabled) setMergeMode(value);
                            }}
                            aria-pressed={active}
                            className={cn(
                              "inline-flex items-baseline gap-1.5 rounded-full px-3.5 py-2 text-[13px] transition-colors",
                              disabled
                                ? "wght-450 cursor-not-allowed text-[var(--color-apple-muted)]/45"
                                : active
                                  ? "wght-560 bg-[var(--color-apple-ink)] text-white"
                                  : "wght-450 text-[var(--color-apple-muted)] hover:bg-[var(--color-apple-pearl)] hover:text-[var(--color-apple-ink)]",
                            )}
                          >
                            {label}
                            <span
                              className={cn(
                                "text-[11px] wght-450",
                                active ? "text-white/65" : "text-[var(--color-apple-muted)]/65",
                              )}
                            >
                              {subtitle}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <p
                    className="mt-2 text-[11px] wght-450 leading-[1.5] text-[var(--color-apple-muted)]"
                    style={{ letterSpacing: "-0.012em" }}
                  >
                    {mergeMode === "merge" && canMerge
                      ? mergeHint
                      : `${pendingFiles.length}개 파일이 각각 별도 자료로 등록돼요.`}
                    {!canMerge && (
                      <span className="ml-1 text-[var(--color-urgent-strong)]">{mergeHint}</span>
                    )}
                  </p>
                </div>
              );
            })()}

          {pickedType !== "exam" && (
            <div className="mt-6">
              <SummaryScopePicker value={summaryScope} onChange={setSummaryScope} />
              <AiSourceToggle className="mt-6" />
            </div>
          )}
          {/* 첫 요약 한 줄 요청 — 자료 안에서 어디를 강조할지. 자료 밖 생성은 서버 가드가 거부.
              비워두면 일반 요약(기존 동작). 120자 cap은 input + 서버 양쪽. */}
          <div className="mt-6" hidden={pickedType === "exam"}>
            <label
              htmlFor="upload-intent-note"
              className="block text-[12px] wght-700 text-[var(--color-apple-muted)]"
            >
              요약 요청 <span className="wght-450 normal-case opacity-70">(선택)</span>
            </label>
            <input
              id="upload-intent-note"
              type="text"
              value={intentNote}
              maxLength={120}
              onChange={(e) => setIntentNote(e.target.value)}
              placeholder="예: 시험에 나오는 공식 중심으로 정리"
              aria-describedby="upload-intent-help"
              className="mt-2.5 w-full rounded-lg border border-[var(--color-apple-hairline)] bg-transparent px-3 py-2 text-base wght-450 text-[var(--color-apple-ink)] outline-none focus:border-[var(--color-apple-action)] placeholder:text-[var(--color-apple-muted)]"
              style={{ letterSpacing: "-0.012em" }}
            />
            <p
              id="upload-intent-help"
              className="mt-2 text-[11px] wght-450 leading-[1.5] text-[var(--color-apple-muted)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              자료 안에서 강조할 지점을 적어주세요.
            </p>
          </div>
        </div>
      </Modal>
    </>
  );
}
