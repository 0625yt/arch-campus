"use client";

import {
  ArrowRight,
  Check,
  ChevronDown,
  FileText,
  LoaderCircle,
  Paperclip,
  Presentation,
  X,
} from "lucide-react";
import { type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import type { ChatPlanT } from "@/lib/assignment-chat";
import { findAssignmentDeadline } from "@/lib/assignment-deadline";
import { REPORT_TYPES, type ReportType } from "@/lib/assignment-types";
import {
  ASSIGNMENT_BRIEF_MAX_CHARS,
  ASSIGNMENT_REQUEST_MAX_CHARS,
  ASSIGNMENT_RUBRIC_MAX_CHARS,
  type AssignmentBriefT,
  type AssignmentSourceT,
} from "@/lib/assignment-workspace";
import {
  type AssignmentPdfWithRole,
  assignmentResponse,
  uploadAssignmentPdf,
} from "@/lib/assignment-workspace-client";
import { clientErrorMessage } from "@/lib/client-error";
import { useJob } from "@/lib/hooks/use-job";
import { keyedItems } from "@/lib/keyed-items";
import type { PresentationOutputT, ReportStructureOutputT } from "@/lib/schemas";
import { WIZARD_MATERIAL_LIMIT, WIZARD_NOTES_LIMIT } from "@/lib/wizard-limits";
import { PresentationResultCard } from "../presentation/wizard";
import { ReportStructureResultCard } from "../report-structure/wizard";
import { SubmissionReviewForm } from "../submission-review/review-form";
import {
  type AccountAssignment,
  type AssignmentSnapshot,
  AssignmentStartContext,
  type AssignmentSyncStatus,
  assignmentStorageKey,
  assignmentSyncLabels,
  deleteAssignmentProject,
  loadAssignmentState,
  loadDeletedAssignmentIds,
  readSavedAssignments,
  removeSavedAssignments,
  saveAssignment,
  syncAssignmentState,
} from "./assignment-storage";

import { AssignmentDeadline } from "./deadline";

type Role = AssignmentPdfWithRole["role"];
type Kind = "report" | "slides";
type Step = 0 | 1 | 2 | 3;
type Attached = AssignmentPdfWithRole & { useAsReading: boolean };
type LibraryMaterial = { id: string; title: string };
type OutputMode = "outline" | "draft";
type AssignmentRequest = {
  topic: string;
  reportType: ReportType;
  targetPages: number;
  durationMin: number;
  slideCount?: number;
  notes?: string;
  assignmentRubric: string;
  additionalRequest?: string;
  outputMode: OutputMode;
  materialIds: string[];
  workspaceSources: AssignmentSourceT[];
};

const steps = ["안내 입력", "과제 조건", "작성 요청", "결과"];
const formats = {
  report: { label: "리포트", file: "Word", extension: ".docx", icon: FileText },
  slides: { label: "발표", file: "PowerPoint", extension: ".pptx", icon: Presentation },
} as const;
const outputLabels = { outline: "작성 가이드", draft: "편집할 초안" };
const field =
  "min-h-11 w-full min-w-0 rounded-lg border border-line-strong bg-bg px-3 py-2.5 text-sm leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const primary =
  "inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-full bg-accent px-4 py-2 text-sm wght-620 text-on-accent hover:bg-accent-strong disabled:opacity-45";
const secondary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line-strong px-3.5 py-2 text-sm wght-560 text-fg hover:bg-surface-strong disabled:opacity-45";

type SavedAssignment = {
  step: Step;
  files: Attached[];
  pasted: string;
  library: string[];
  brief: AssignmentBriefT | null;
  briefThreadId?: string | null;
  noticeDate?: number;
  title: string;
  rubric: string;
  notes: string;
  extra: string;
  mode: OutputMode;
  submitted: AssignmentRequest | null;
  activeResult: Kind;
  kinds: Kind[];
  reportType: ReportType;
  pages: string;
  minutes: string;
  slideCount: string;
  jobs: Partial<Record<Kind, string>>;
  failures: Partial<Record<Kind, string>>;
  updatedAt: number;
};

function projectList(projects: Record<string, SavedAssignment>) {
  return Object.entries(projects)
    .map(([id, project]) => ({
      id,
      title:
        project.title ||
        project.pasted.trim().split("\n")[0]?.slice(0, 48) ||
        project.files[0]?.source.title ||
        "제목 없는 과제",
      updatedAt: project.updatedAt,
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function AssignmentWorkspace({
  materials,
  chatPlan,
  chatFiles,
  initialRequest,
  ownerId,
  conversationId,
  initialProject,
}: {
  materials: LibraryMaterial[];
  chatPlan?: ChatPlanT;
  chatFiles?: AssignmentPdfWithRole[];
  initialRequest?: string;
  ownerId?: string;
  conversationId?: string;
  initialProject?: string;
}) {
  const startVersion = useContext(AssignmentStartContext);
  const [step, setStep] = useState<Step>(chatPlan ? 1 : 0);
  const [files, setFiles] = useState<Attached[]>(() =>
    (chatFiles ?? []).map((file) => ({
      ...file,
      useAsReading: false,
    })),
  );
  const [pasted, setPasted] = useState("");
  const noticeDate = useRef<number | undefined>(undefined);
  const [library, setLibrary] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [brief, setBrief] = useState<AssignmentBriefT | null>(null);
  const [briefThreadId, setBriefThreadId] = useState<string | null>(null);
  const [title, setTitle] = useState(chatPlan?.topic ?? "");
  const [rubric, setRubric] = useState(chatPlan?.confirmedConditions.join("\n") ?? "");
  const [notes, setNotes] = useState(
    chatPlan?.studentNotes.join("\n").slice(0, WIZARD_NOTES_LIMIT) ?? "",
  );
  const [extra, setExtra] = useState(initialRequest ?? "");
  const [mode, setMode] = useState<OutputMode>(
    chatPlan && !chatPlan.guideOnly ? "draft" : "outline",
  );
  const [submitted, setSubmitted] = useState<AssignmentRequest | null>(null);
  const [activeResult, setActiveResult] = useState<Kind>("report");
  const [kinds, setKinds] = useState<Kind[]>(() => {
    if (chatPlan?.kind === "both") return ["report", "slides"];
    if (chatPlan?.kind === "report" || chatPlan?.kind === "slides") return [chatPlan.kind];
    return [];
  });
  const [reportType, setReportType] = useState<ReportType>(chatPlan?.reportType ?? "분석");
  const [pages, setPages] = useState(chatPlan?.targetPages?.toString() ?? "");
  const [minutes, setMinutes] = useState(chatPlan?.durationMin?.toString() ?? "");
  const [slideCount, setSlideCount] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [jobs, setJobs] = useState<Partial<Record<Kind, string>>>({});
  const [failures, setFailures] = useState<Partial<Record<Kind, string>>>({});
  const headerRef = useRef<HTMLHeadingElement>(null);
  const readingRef = useRef<HTMLDetailsElement>(null);
  const lock = useRef(false);
  const totalFiles = files.length + library.length;
  const hasBrief = Boolean(pasted.trim()) || files.some((item) => item.role === "brief");
  const sourceCount =
    library.length + files.filter((item) => item.role === "reading" || item.useAsReading).length;
  const canDraft = sourceCount > 0 && Boolean(notes.trim());
  const briefLength =
    pasted.trim().length +
    files
      .filter((file) => file.role === "brief")
      .reduce((total, file) => total + file.source.fullText.trim().length, 0);
  const ready =
    title.trim().length >= 2 &&
    kinds.length > 0 &&
    (!kinds.includes("report") || (Number(pages) >= 1 && Number(pages) <= 20)) &&
    (!kinds.includes("slides") ||
      (Number.isInteger(Number(minutes)) &&
        Number(minutes) >= 3 &&
        Number(minutes) <= 40 &&
        (!slideCount ||
          (Number.isInteger(Number(slideCount)) &&
            Number(slideCount) >= 4 &&
            Number(slideCount) <= 12))));

  const scope = conversationId ? `chat:${conversationId}` : "projects";
  const storageKey = ownerId ? assignmentStorageKey(ownerId, scope) : null;
  const [accountProjects, setAccountProjects] = useState<AccountAssignment[]>([]);
  const [syncStatus, setSyncStatus] = useState<AssignmentSyncStatus>("waiting");
  const restored = useRef(false);
  const pending = useRef<AssignmentSnapshot<SavedAssignment> | null>(null);
  const deletedProjects = useRef(new Set<string>());
  const version = useRef(0);
  const [savedProjects, setSavedProjects] = useState<
    { id: string; title: string; updatedAt: number }[]
  >([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [storageReady, setStorageReady] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [deleteError, setDeleteError] = useState("");

  function restore(saved: SavedAssignment) {
    setStep(saved.step);
    setFiles(saved.files);
    setPasted(saved.pasted);
    noticeDate.current = saved.noticeDate ?? (saved.updatedAt || undefined);
    setLibrary(saved.library.filter((id) => materials.some((item) => item.id === id)));
    setBrief(saved.brief);
    setBriefThreadId(saved.briefThreadId ?? null);
    setTitle(saved.title);
    setRubric(saved.rubric);
    setNotes(saved.notes);
    setExtra(saved.extra);
    setMode(saved.mode);
    setSubmitted(saved.submitted);
    setActiveResult(saved.activeResult);
    setKinds(saved.kinds);
    setReportType(saved.reportType);
    setPages(saved.pages);
    setMinutes(saved.minutes);
    setSlideCount(saved.slideCount);
    setJobs(saved.jobs);
    setFailures(
      saved.submitted && saved.step === 3
        ? {
            ...Object.fromEntries(
              saved.kinds
                .filter((kind) => !saved.jobs[kind])
                .map((kind) => [kind, "작업을 시작하지 못했어요. 다시 시도할 수 있어요."]),
            ),
            ...saved.failures,
          }
        : saved.failures,
    );
  }

  function startEmptyProject() {
    version.current = 0;
    restore({
      step: 0,
      files: [],
      pasted: "",
      library: [],
      brief: null,
      title: "",
      rubric: "",
      notes: "",
      extra: "",
      mode: "outline",
      submitted: null,
      activeResult: "report",
      kinds: [],
      reportType: "분석",
      pages: "",
      minutes: "",
      slideCount: "",
      jobs: {},
      failures: {},
      updatedAt: 0,
    });
    setProjectId(crypto.randomUUID());
  }

  function forgetDeletedProject(id: string) {
    deletedProjects.current.add(id);
    if (storageKey) {
      try {
        removeSavedAssignments(storageKey, [id]);
      } catch {
        // The server deletion still takes precedence over the local cache.
      }
    }
    setSavedProjects((list) => list.filter((item) => item.id !== id));
    setAccountProjects((list) => list.filter((item) => item.id !== id));
  }

  function resetDeletedProject(id: string) {
    forgetDeletedProject(id);
    const url = new URL(window.location.href);
    if (url.searchParams.get("project") === id) {
      url.searchParams.delete("project");
      window.history.replaceState(null, "", url);
    }
    startEmptyProject();
  }

  function finishSync(item: AssignmentSnapshot<SavedAssignment>, status: AssignmentSyncStatus) {
    if (pending.current !== item) return;
    setSyncStatus(status);
    if (status === "saved" || status === "deleted") pending.current = null;
    if (status === "deleted") resetDeletedProject(item.id);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: Scope and explicit navigation control hydration.
  useEffect(() => {
    if (!storageKey) return;
    const key = storageKey;
    let cancelled = false;
    async function initialize() {
      try {
        const projects = readSavedAssignments<SavedAssignment>(key);
        const cachedIds = [...new Set(Object.keys(projects).concat(initialProject ?? []))];
        const [accountList, deletedIds] = await Promise.all([
          loadAssignmentState<AccountAssignment[]>(scope, undefined, ownerId).catch(() => null),
          scope === "projects" ? loadDeletedAssignmentIds(cachedIds).catch(() => []) : [],
        ]);
        if (cancelled) return;
        for (const id of deletedIds) {
          deletedProjects.current.add(id);
          delete projects[id];
        }
        if (deletedIds.length > 0) {
          try {
            removeSavedAssignments(key, deletedIds);
          } catch {
            // Deleted projects stay hidden for this session even if the cache is unavailable.
          }
        }
        const list = projectList(projects);
        const remote =
          accountList?.filter(
            (item) => scope !== "projects" || !deletedProjects.current.has(item.id),
          ) ?? null;
        setAccountProjects(remote ?? []);
        const latest = remote?.[0];
        const id =
          initialProject ??
          (startVersion === 0
            ? latest && latest.version > (list[0]?.updatedAt ?? 0)
              ? latest.id
              : list[0]?.id
            : undefined);
        const local = id ? projects[id] : undefined;
        const remoteVersion = remote?.find((entry) => entry.id === id)?.version;
        const entry =
          id && (remoteVersion ?? 0) > (local?.updatedAt ?? 0)
            ? await loadAssignmentState<AssignmentSnapshot<SavedAssignment> | null>(
                scope,
                id,
                ownerId,
              ).catch(() => null)
            : null;
        if (cancelled) return;
        const selected = entry?.snapshot ?? local;
        if (selected && id) {
          restored.current = true;
          version.current = selected.updatedAt;
          restore(selected);
          if (entry) {
            try {
              saveAssignment(key, id, selected);
            } catch {
              // The account still has a copy if local storage is full.
            }
            setSyncStatus("saved");
          } else if ((remoteVersion ?? 0) < selected.updatedAt) {
            const item = projectList({ [id]: selected })[0];
            const next = {
              id,
              title: item.title.slice(0, 180),
              version: selected.updatedAt,
              snapshot: selected,
            };
            pending.current = next;
            setSyncStatus(remote ? "saving" : "offline");
            if (remote)
              void syncAssignmentState(scope, next, ownerId).then((status) => {
                if (!cancelled) finishSync(next, status);
              });
          } else {
            setSyncStatus(remote ? "saved" : "offline");
          }
        } else if (initialProject) {
          setError(
            deletedProjects.current.has(initialProject)
              ? "이미 삭제된 과제예요."
              : "이 과제를 불러오지 못했어요. 다른 기기에서 저장했는지 확인해 주세요.",
          );
        }
        setSavedProjects(entry && id ? projectList({ ...projects, [id]: entry.snapshot }) : list);
        setProjectId(selected && id ? id : crypto.randomUUID());
      } catch {
        setSaveFailed(true);
        setProjectId(crypto.randomUUID());
      } finally {
        if (!cancelled) setStorageReady(true);
      }
    }
    void initialize();
    return () => {
      cancelled = true;
    };
  }, [storageKey, scope, startVersion, initialProject]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: The saved list is an output of this effect.
  useEffect(() => {
    if (!storageReady || !storageKey || !projectId) return;
    if (scope === "projects" && deletedProjects.current.has(projectId)) return;
    if (restored.current) {
      restored.current = false;
      return;
    }
    let stored = true;
    if (
      !pasted &&
      !title &&
      !files.length &&
      !notes &&
      !brief &&
      !submitted &&
      !rubric &&
      !extra &&
      !savedProjects.some(({ id }) => id === projectId)
    )
      return;
    const updatedAt = Math.max(Date.now(), version.current + 1);
    version.current = updatedAt;
    const snapshot: SavedAssignment = {
      step,
      files,
      pasted,
      library,
      brief,
      briefThreadId,
      noticeDate: noticeDate.current,
      title,
      rubric,
      notes,
      extra,
      mode,
      submitted,
      activeResult,
      kinds,
      reportType,
      pages,
      minutes,
      slideCount,
      jobs,
      failures,
      updatedAt,
    };
    try {
      saveAssignment(storageKey, projectId, snapshot);
      const local = readSavedAssignments<SavedAssignment>(storageKey);
      if (scope === "projects") {
        for (const id of deletedProjects.current) delete local[id];
      }
      setSavedProjects(projectList(local));
    } catch {
      stored = false;
    }
    setSaveFailed(!stored);
    const next = {
      id: projectId,
      title: projectList({ [projectId]: snapshot })[0].title.slice(0, 180),
      version: updatedAt,
      snapshot,
    };
    pending.current = next;
    setSyncStatus("saving");
    const sync = () => {
      if (pending.current !== next) return;
      void syncAssignmentState(scope, next, ownerId).then((status) => {
        finishSync(next, status);
      });
    };
    if (stored) {
      const timer = setTimeout(sync, 650);
      return () => clearTimeout(timer);
    }
    sync();
  }, [
    storageReady,
    storageKey,
    scope,
    projectId,
    step,
    files,
    pasted,
    library,
    brief,
    briefThreadId,
    title,
    rubric,
    notes,
    extra,
    mode,
    submitted,
    activeResult,
    kinds,
    reportType,
    pages,
    minutes,
    slideCount,
    jobs,
    failures,
  ]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Retry the current snapshot without resubscribing after each edit.
  useEffect(() => {
    function retry() {
      const item = pending.current;
      if (item)
        void syncAssignmentState(scope, item, ownerId).then((status) => {
          finishSync(item, status);
        });
    }
    window.addEventListener("online", retry);
    window.addEventListener("pagehide", retry);
    return () => {
      window.removeEventListener("online", retry);
      window.removeEventListener("pagehide", retry);
      const item = pending.current;
      if (item) void syncAssignmentState(scope, item, ownerId);
    };
  }, [scope]);

  async function switchProject(id: string) {
    if (!storageKey || busy) return;
    try {
      setError("");
      const outgoing = pending.current;
      if (outgoing && outgoing.id !== id) void syncAssignmentState(scope, outgoing, ownerId);
      pending.current = null;
      setSyncStatus("waiting");
      if (id) {
        setBusy("과제를 불러오는 중");
        const local = readSavedAssignments<SavedAssignment>(storageKey)[id];
        const [entry, deleted] = await Promise.all([
          loadAssignmentState<AssignmentSnapshot<SavedAssignment> | null>(scope, id, ownerId).catch(
            () => null,
          ),
          scope === "projects" && local ? loadDeletedAssignmentIds([id]).catch(() => []) : [],
        ]);
        if (deleted.length > 0) {
          forgetDeletedProject(id);
          setError("이미 삭제된 과제예요.");
          return;
        }
        const saved = entry && entry.version >= (local?.updatedAt ?? 0) ? entry.snapshot : local;
        if (!saved) {
          setError("과제를 불러오지 못했어요. 연결을 확인하고 다시 열어 주세요.");
          return;
        }
        restored.current = true;
        version.current = saved.updatedAt;
        if (entry?.snapshot === saved) {
          try {
            saveAssignment(storageKey, id, saved);
          } catch {
            // The loaded account snapshot remains available.
          }
          setSyncStatus("saved");
        } else {
          setSyncStatus("offline");
        }
        restore(saved);
        setProjectId(id);
      } else {
        startEmptyProject();
      }
    } catch {
      setSaveFailed(true);
    } finally {
      setBusy("");
    }
  }

  async function confirmDeletion() {
    if (!deleteTarget || busy) return;
    const { id } = deleteTarget;
    setDeleteError("");
    setBusy("과제를 삭제하는 중");
    try {
      await deleteAssignmentProject(id);
      if (pending.current?.id === id) pending.current = null;
      resetDeletedProject(id);
      setDeleteTarget(null);
      setError("");
      setSaveFailed(false);
      setSyncStatus("deleted");
      requestAnimationFrame(() => headerRef.current?.focus());
    } catch {
      setDeleteError("과제를 삭제하지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy("");
    }
  }

  function go(next: Step) {
    setError("");
    setStep(next);
    requestAnimationFrame(() => headerRef.current?.focus());
  }

  async function act(message: string, run: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(message);
    setError("");
    try {
      await run();
    } catch (cause) {
      setError(clientErrorMessage(cause, "잠시 후 다시 시도해 주세요."));
    } finally {
      setBusy("");
      lock.current = false;
    }
  }

  async function attach(fileList: FileList | null, role: Role) {
    const list = Array.from(fileList ?? []);
    if (!list.length) return;
    if (totalFiles + list.length > WIZARD_MATERIAL_LIMIT) {
      setError("PDF와 학습 자료를 합쳐 8개까지 연결할 수 있어요.");
      return;
    }
    await act("PDF 본문을 읽는 중", async () => {
      const errors: string[] = [];
      for (const pdf of list) {
        try {
          const data = await uploadAssignmentPdf(pdf);
          setFiles((current) => [...current, { ...data, role, useAsReading: false }]);
        } catch (cause) {
          errors.push(`${pdf.name} — ${clientErrorMessage(cause, "읽지 못했어요.")}`);
        }
      }
      if (errors.length) setError(errors.join("\n"));
    });
  }

  function startManual() {
    noticeDate.current ??= Date.now();
    setBrief(null);
    if (pasted.trim() && !rubric) setRubric(pasted.trim().slice(0, ASSIGNMENT_RUBRIC_MAX_CHARS));
    go(1);
  }

  async function analyze() {
    noticeDate.current ??= Date.now();
    if (briefLength > ASSIGNMENT_BRIEF_MAX_CHARS) return;
    await act("과제 안내에서 제출 조건을 찾는 중", async () => {
      const documents = files.filter((item) => item.role === "brief").map((item) => item.source);
      if (pasted.trim())
        documents.push({
          id: crypto.randomUUID(),
          title: "붙여 넣은 과제 안내",
          fullText: pasted.trim(),
        });
      const { brief: next, conversationId } = await assignmentResponse<{
        brief: AssignmentBriefT;
        conversationId?: string | null;
      }>(
        await fetch("/api/wizards/assignment/brief", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ documents }),
        }),
      );
      setBrief(next);
      setBriefThreadId(conversationId ?? null);
      setTitle(next.title);
      setReportType(next.reportType);
      setKinds([...new Set(next.deliverables)]);
      setPages(next.targetPages != null ? String(next.targetPages) : "");
      setMinutes(next.durationMin != null ? String(next.durationMin) : "");
      setSlideCount("");
      setRubric(
        [
          `과제에서 할 일: ${next.task}`,
          ...next.requirements.map((item) => `[${item.category}] ${item.quote}`),
        ]
          .join("\n")
          .slice(0, ASSIGNMENT_RUBRIC_MAX_CHARS),
      );
      setMode(
        next.requirements.some(
          (item) =>
            item.category === "AI 사용" &&
            /금지|허용하지|불가|prohibit|not (?:allowed|permitted)|must not/i.test(item.quote),
        )
          ? "outline"
          : "draft",
      );
      go(1);
    });
  }

  function toggleKind(kind: Kind) {
    setKinds((current) =>
      current.includes(kind) ? current.filter((item) => item !== kind) : [...current, kind],
    );
  }

  async function enqueue(kind: Kind, request: AssignmentRequest) {
    const { reportType, targetPages, durationMin, slideCount, ...common } = request;
    const body =
      kind === "report"
        ? { ...common, reportType, targetPages, audience: "교수님" }
        : { ...common, durationMin, slideCount, audience: "교수님", goal: "이해" };
    try {
      const { jobId } = await assignmentResponse<{ jobId: string }>(
        await fetch(`/api/wizards/${kind === "report" ? "report-structure" : "presentation"}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...body, conversationTool: "assignment" }),
        }),
      );
      if (!jobId) throw new Error("작업을 시작하지 못했어요.");
      setJobs((current) => ({ ...current, [kind]: jobId }));
      setFailures((current) => ({ ...current, [kind]: undefined }));
    } catch (cause) {
      setFailures((current) => ({
        ...current,
        [kind]: clientErrorMessage(cause, "작업을 시작하지 못했어요."),
      }));
    }
  }

  function submit() {
    if (!ready || (mode === "draft" && !canDraft)) return;
    const request: AssignmentRequest = {
      topic: title.trim(),
      reportType,
      targetPages: Number(pages),
      durationMin: Number(minutes),
      slideCount: slideCount ? Number(slideCount) : undefined,
      notes: notes.trim() || undefined,
      assignmentRubric: rubric.trim(),
      additionalRequest: extra.trim() || undefined,
      outputMode: mode,
      materialIds: library,
      workspaceSources: files
        .filter((item) => item.role === "reading" || item.useAsReading)
        .map((item) => item.source),
    };
    setSubmitted(request);
    setActiveResult(kinds[0]);
    setJobs({});
    setFailures({});
    go(3);
    void act("초안 생성 시작", async () => {
      await Promise.all(kinds.map((kind) => enqueue(kind, request)));
    });
  }

  const projectOptions = new Map(
    accountProjects.map((item) => [item.id, { ...item, updatedAt: item.version }]),
  );
  for (const item of savedProjects) {
    if (item.updatedAt >= (projectOptions.get(item.id)?.updatedAt ?? 0))
      projectOptions.set(item.id, { ...item, version: item.updatedAt });
  }
  const projects = [...projectOptions.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  const currentProject = projects.find((item) => item.id === projectId);

  if (storageKey && !storageReady)
    return (
      <p className="py-5 text-sm text-fg-muted" role="status">
        과제를 불러오는 중…
      </p>
    );

  const visibleMaterials = materials.filter(
    (material) =>
      library.includes(material.id) ||
      material.title.toLowerCase().includes(search.trim().toLowerCase()),
  );

  return (
    <div className="min-w-0 space-y-4">
      {storageKey && storageReady && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
          {!conversationId && projects.length > 0 && (
            <label className="inline-flex items-center gap-2">
              저장한 과제
              <select
                value={projects.some(({ id }) => id === projectId) ? (projectId ?? "") : ""}
                disabled={!!busy}
                onChange={(event) => switchProject(event.currentTarget.value)}
                className="min-h-11 max-w-52 rounded-lg border border-line bg-bg px-2 text-sm text-fg"
              >
                <option value="">새 과제</option>
                {projects.map(({ id, title }) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!conversationId && currentProject && (
            <>
              <button
                type="button"
                disabled={!!busy}
                className="min-h-11 rounded-lg px-2 text-accent hover:bg-surface"
                onClick={() => switchProject("")}
              >
                새 과제 시작
              </button>
              <button
                type="button"
                disabled={!!busy}
                className="min-h-11 rounded-lg px-2 text-fg-muted hover:bg-surface hover:text-fg disabled:opacity-45"
                onClick={() => {
                  setDeleteError("");
                  setDeleteTarget(currentProject);
                }}
              >
                과제 삭제
              </button>
            </>
          )}
          <span role="status">
            {saveFailed && syncStatus !== "saved"
              ? "이 기기에 저장하지 못했어요."
              : assignmentSyncLabels[syncStatus] || "입력하면 자동 저장돼요."}
          </span>
        </div>
      )}
      {deleteTarget && (
        <ConfirmDialog
          open
          title="저장한 과제를 삭제할까요?"
          description={`“${deleteTarget.title}” 과제를 삭제하면 되돌릴 수 없어요.\n캘린더 마감 일정과 이전 생성 결과는 유지돼요.`}
          confirmLabel="과제 삭제"
          destructive
          focusCancel
          onConfirm={confirmDeletion}
          onClose={() => setDeleteTarget(null)}
        >
          {deleteError && (
            <p className="text-sm text-fg" role="alert">
              {deleteError}
            </p>
          )}
        </ConfirmDialog>
      )}
      <ol aria-label="과제 준비 단계" className="grid grid-cols-4 gap-1.5">
        {steps.map((label, index) => (
          <li
            key={label}
            aria-current={index === step ? "step" : undefined}
            className={`min-w-0 border-b-2 px-1 pb-2 text-center text-xs leading-snug sm:px-2 sm:text-sm ${
              index === step ? "border-accent wght-700 text-accent" : "border-line text-fg-muted"
            }`}
          >
            {label}
          </li>
        ))}
      </ol>
      <section className="native-card min-w-0 p-4 sm:p-6">
        <h2
          ref={headerRef}
          tabIndex={-1}
          className="text-xl wght-700 outline-none"
          aria-live="polite"
        >
          {step === 0 ? "과제 안내" : steps[step]}
        </h2>
        {step === 0 && (
          <>
            <label className="mt-4 block text-sm wght-620">
              교수님 공지 붙여넣기
              <textarea
                className={`${field} mt-2`}
                rows={3}
                value={pasted}
                disabled={!!busy}
                maxLength={ASSIGNMENT_BRIEF_MAX_CHARS}
                placeholder="LMS 공지나 교수님이 주신 과제 문항을 붙여 넣으세요."
                onChange={(event) => setPasted(event.target.value)}
              />
            </label>
            <div className="mt-3">
              <AttachmentButton
                title="과제 안내 PDF"
                description="공지, 문제, 채점표"
                disabled={!!busy}
                onSelect={(list) => void attach(list, "brief")}
              />
            </div>
            <p className="mt-3 break-keep text-xs leading-relaxed text-fg-muted">
              안내만으로 작성 가이드를 받을 수 있어요. 초안에는 읽기 자료와 내 메모를 연결해 주세요.
            </p>
            {files.some((item) => item.role === "brief") && (
              <ul className="mt-4 space-y-2">
                {files
                  .filter((item) => item.role === "brief")
                  .map((item) => (
                    <li
                      key={item.source.id}
                      className="rounded-xl border border-[var(--color-apple-hairline)] p-3"
                    >
                      <div className="flex items-start gap-2">
                        <FileText className="mt-0.5 shrink-0" size={17} aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm wght-620">{item.source.title}</p>
                          <p className="text-xs text-[var(--color-apple-muted)]">
                            {item.role === "brief" ? "안내" : "읽기 자료"}
                            {item.pageCount ? ` · ${item.pageCount}쪽` : ""}
                            {item.needsReview && " · 인식 내용 확인 필요"}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={!!busy}
                          aria-label={`${item.source.title} 제거`}
                          onClick={() =>
                            setFiles((current) =>
                              current.filter((file) => file.source.id !== item.source.id),
                            )
                          }
                          className="rounded-lg p-2"
                        >
                          <X size={16} aria-hidden />
                        </button>
                      </div>
                      {item.role === "brief" && (
                        <label className="mt-2 flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={item.useAsReading}
                            disabled={!!busy}
                            onChange={(event) => {
                              const useAsReading = event.target.checked;
                              setFiles((current) =>
                                current.map((file) =>
                                  file.source.id === item.source.id
                                    ? { ...file, useAsReading }
                                    : file,
                                ),
                              );
                            }}
                          />
                          이 PDF를 읽기 자료에도 포함
                        </label>
                      )}
                    </li>
                  ))}
              </ul>
            )}
            {briefLength > ASSIGNMENT_BRIEF_MAX_CHARS && (
              <p className="mt-2 text-xs text-urgent" role="status">
                안내 PDF 본문과 붙여 넣은 내용을 합쳐 42,000자까지 읽을 수 있어요. 과제 조건이 있는
                부분만 남겨 주세요.
              </p>
            )}
            {totalFiles > 0 && (
              <p className="mt-2 text-xs text-fg-muted">
                연결 자료 {totalFiles}개 / {WIZARD_MATERIAL_LIMIT}개 · 초안에 반영할 읽기 자료{" "}
                {sourceCount}개
              </p>
            )}
            <Actions>
              <button
                type="button"
                className={hasBrief ? secondary : primary}
                disabled={!!busy}
                onClick={startManual}
              >
                과제 조건 직접 입력
              </button>
              {hasBrief && (
                <button
                  type="button"
                  className={primary}
                  disabled={!!busy || briefLength > ASSIGNMENT_BRIEF_MAX_CHARS}
                  onClick={analyze}
                >
                  과제 안내 읽기 <ArrowRight size={16} aria-hidden />
                </button>
              )}
            </Actions>
          </>
        )}
        {step === 1 && (
          <>
            <Coach>
              {brief?.task ??
                "과제 주제와 만들 파일을 정하고, 교수님이 안내한 평가·제출 조건을 반영하세요."}
            </Coach>
            {brief?.requirements.length ? (
              <details className="mt-4 rounded-lg border border-line bg-surface px-3 sm:px-4">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm wght-620">
                  과제 조건의 원문 근거 {brief.requirements.length}개
                  <ChevronDown size={15} aria-hidden />
                </summary>
                <ul className="divide-y divide-line border-t border-line">
                  {keyedItems(brief.requirements).map(({ item, key }) => (
                    <li key={key} className="py-2.5">
                      <details>
                        <summary className="cursor-pointer break-words text-sm">
                          <span className="mr-2 wght-620">{item.category}</span>
                          {item.label}
                        </summary>
                        <p className="mt-2 break-words pl-3 text-xs text-[var(--color-apple-muted)]">
                          {item.title}
                          {item.page ? ` · PDF ${item.page}쪽` : ""}
                        </p>
                        <blockquote className="mt-1 break-words rounded-lg bg-[var(--color-apple-pearl)] px-3 py-2 text-sm">
                          {item.quote}
                        </blockquote>
                      </details>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            {!!brief?.uncertainties.length && (
              <div className="mt-4 rounded-xl bg-[var(--color-apple-pearl)] p-3 text-sm">
                <p className="wght-620">직접 확인할 조건</p>
                <ul className="mt-1 list-[''] space-y-1.5">
                  {keyedItems(brief.uncertainties).map(({ item, key }) => (
                    <li key={key}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            <label className="mt-5 block text-sm wght-620">
              과제 주제
              <input
                className={`${field} mt-2`}
                value={title}
                maxLength={180}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <fieldset className="mt-4 grid gap-2 sm:grid-cols-2">
              <legend className="mb-2 text-sm wght-620">만들 파일</legend>
              {(["report", "slides"] as const).map((kind) => {
                const { label, file, extension, icon: Icon } = formats[kind];
                return (
                  <Choice
                    key={kind}
                    active={kinds.includes(kind)}
                    onClick={() => toggleKind(kind)}
                    icon={<Icon size={17} aria-hidden />}
                    label={`${label} · ${file}`}
                    detail={extension}
                  />
                );
              })}
            </fieldset>
            {kinds.includes("report") && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="text-sm wght-620">
                  리포트 유형
                  <select
                    value={reportType}
                    className={`${field} mt-2`}
                    onChange={(event) => setReportType(event.target.value as ReportType)}
                  >
                    {REPORT_TYPES.map((type) => (
                      <option key={type}>{type}</option>
                    ))}
                  </select>
                </label>
                <label className="text-sm wght-620">
                  목표 쪽수
                  <input
                    type="number"
                    min={1}
                    max={20}
                    step="any"
                    className={`${field} mt-2`}
                    value={pages}
                    placeholder="예: 3"
                    onChange={(event) => setPages(event.target.value)}
                  />
                </label>
              </div>
            )}
            {kinds.includes("slides") && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="text-sm wght-620">
                  발표 시간 (분)
                  <input
                    type="number"
                    min={3}
                    max={40}
                    className={`${field} mt-2`}
                    value={minutes}
                    placeholder="예: 7"
                    onChange={(event) => setMinutes(event.target.value)}
                  />
                </label>
                <label className="text-sm wght-620">
                  슬라이드 수 (선택)
                  <input
                    type="number"
                    min={4}
                    max={12}
                    className={`${field} mt-2`}
                    value={slideCount}
                    placeholder="발표 시간에 맞춰 추천"
                    onChange={(event) => setSlideCount(event.target.value)}
                  />
                </label>
              </div>
            )}
            <label className="mt-5 block text-sm wght-620">
              반영할 평가·제출 조건
              <textarea
                className={`${field} mt-2`}
                rows={4}
                value={rubric}
                maxLength={ASSIGNMENT_RUBRIC_MAX_CHARS}
                placeholder="공지와 다른 조건이 있으면 고쳐 주세요."
                onChange={(event) => setRubric(event.target.value)}
              />
            </label>
            <Actions>
              <button type="button" className={secondary} onClick={() => go(0)}>
                안내·자료 수정
              </button>
              <button type="button" className={primary} disabled={!ready} onClick={() => go(2)}>
                요청 작성 <ArrowRight size={16} aria-hidden />
              </button>
            </Actions>
          </>
        )}
        {step === 2 && (
          <>
            <Coach>
              {brief?.question ??
                "자료를 읽고 어떤 점이 눈에 띄었나요? 관찰, 비교 기준, 잠정 결론을 내 말로 남겨 보세요."}
            </Coach>
            <label className="mt-4 block text-sm wght-620">
              내 생각과 조사 메모
              <textarea
                className={`${field} mt-2`}
                rows={4}
                value={notes}
                maxLength={WIZARD_NOTES_LIMIT}
                placeholder="예: 두 글 모두 정보 검증을 강조하지만, 판단을 미루는 이유는 다르게 설명한다고 생각해요."
                onChange={(event) => setNotes(event.target.value)}
              />
            </label>

            <fieldset className="mt-4 grid gap-2 sm:grid-cols-2">
              <legend className="mb-2 text-sm wght-620">받을 결과</legend>
              <Choice
                active={mode === "draft"}
                onClick={() => setMode("draft")}
                label={outputLabels.draft}
                detail="내 메모와 검증된 근거로 본문·대본 작성"
              />
              <Choice
                active={mode === "outline"}
                onClick={() => setMode("outline")}
                label={outputLabels.outline}
                detail="구성, 작성 질문, 점검 항목 정리"
              />
            </fieldset>
            <details
              ref={readingRef}
              className="mt-3 rounded-lg border border-line p-3"
              open={mode === "draft" || undefined}
            >
              <summary className="cursor-pointer text-sm wght-620">
                읽기 자료 연결 · {sourceCount}개
              </summary>
              <div className="mt-3">
                <AttachmentButton
                  title="읽기 자료 PDF"
                  description="논문, 발췌문, 강의 자료"
                  disabled={!!busy}
                  onSelect={(list) => void attach(list, "reading")}
                />
              </div>
              {files.some((item) => item.role === "reading") && (
                <ul className="mt-4 space-y-2">
                  {files
                    .filter((item) => item.role === "reading")
                    .map((item) => (
                      <li
                        key={item.source.id}
                        className="rounded-xl border border-[var(--color-apple-hairline)] p-3"
                      >
                        <div className="flex items-start gap-2">
                          <FileText className="mt-0.5 shrink-0" size={17} aria-hidden />
                          <div className="min-w-0 flex-1">
                            <p className="break-words text-sm wght-620">{item.source.title}</p>
                            <p className="text-xs text-[var(--color-apple-muted)]">
                              읽기 자료
                              {item.pageCount ? ` · ${item.pageCount}쪽` : ""}
                              {item.needsReview && " · 인식 내용 확인 필요"}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={!!busy}
                            aria-label={`${item.source.title} 제거`}
                            onClick={() =>
                              setFiles((current) =>
                                current.filter((file) => file.source.id !== item.source.id),
                              )
                            }
                            className="rounded-lg p-2"
                          >
                            <X size={16} aria-hidden />
                          </button>
                        </div>
                      </li>
                    ))}
                </ul>
              )}
              {materials.length > 0 && (
                <details className="mt-3 rounded-lg border border-line px-3 py-1">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm wght-620">
                    내 학습 자료에서 연결{library.length ? ` · ${library.length}개` : ""}
                    <ChevronDown size={15} aria-hidden />
                  </summary>
                  <input
                    type="search"
                    aria-label="내 학습 자료 검색"
                    className={`${field} mt-3`}
                    placeholder="자료 제목 검색"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                  <div className="mt-2 max-h-36 space-y-1 overflow-auto">
                    {visibleMaterials.length === 0 && (
                      <p className="text-sm">일치하는 자료가 없어요.</p>
                    )}
                    {visibleMaterials.map((item) => (
                      <label
                        key={item.id}
                        className="flex min-h-11 cursor-pointer items-center gap-2 px-1 py-2 text-sm hover:bg-surface"
                      >
                        <input
                          className="mt-1"
                          type="checkbox"
                          checked={library.includes(item.id)}
                          disabled={
                            !!busy ||
                            (totalFiles >= WIZARD_MATERIAL_LIMIT && !library.includes(item.id))
                          }
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setLibrary((current) =>
                              checked
                                ? [...current, item.id]
                                : current.filter((id) => id !== item.id),
                            );
                          }}
                        />
                        <span className="break-words">{item.title}</span>
                      </label>
                    ))}
                  </div>
                </details>
              )}
            </details>
            {mode === "draft" && !canDraft && (
              <div className="mt-2 flex flex-wrap items-center gap-x-3 rounded-lg bg-surface px-3 py-2 text-sm text-fg-muted">
                <p>편집할 초안에는 내 메모와 읽기 자료가 필요해요.</p>
                {!sourceCount && (
                  <button
                    type="button"
                    className="min-h-11 text-sm wght-620 text-accent hover:underline"
                    onClick={() => {
                      const reading = readingRef.current;
                      if (!reading) return;
                      reading.open = true;
                      reading.scrollIntoView({ block: "nearest" });
                    }}
                  >
                    읽기 자료 연결
                  </button>
                )}
                <button
                  type="button"
                  className="min-h-11 text-sm wght-620 text-accent hover:underline"
                  onClick={() => setMode("outline")}
                >
                  작성 가이드로 바꾸기
                </button>
              </div>
            )}
            {mode === "outline" &&
              brief?.requirements.some(({ category }) => category === "AI 사용") && (
                <p className="mt-3 text-xs leading-relaxed text-fg-muted">
                  과제 안내의 AI 사용 조건을 확인한 뒤 사용할 범위를 정해 주세요.
                </p>
              )}

            <label className="mt-4 block">
              <span className="text-sm wght-620">
                추가 요청 <span className="font-normal text-fg-muted">(선택)</span>
              </span>
              <textarea
                className={`${field} mt-2`}
                rows={3}
                value={extra}
                maxLength={ASSIGNMENT_REQUEST_MAX_CHARS}
                placeholder="예: 두 글의 관점을 표로 비교하고, 발표는 질문으로 시작해 줘."
                onChange={(event) => setExtra(event.target.value)}
              />
            </label>

            <section
              className="mt-5 rounded-lg border border-line bg-surface p-3.5"
              aria-label="생성 요청 확인"
            >
              <h3 className="text-sm wght-700">이렇게 만들어요</h3>
              <p className="mt-1 break-words text-sm wght-620">{title}</p>
              <ul className="mt-2 space-y-1 text-sm text-fg-muted">
                {kinds.map((kind) => (
                  <li key={kind}>
                    {formats[kind].file} {formats[kind].extension} ·{" "}
                    {kind === "report"
                      ? `${reportType} · 목표 ${pages}쪽`
                      : `${minutes}분 발표${slideCount ? ` · ${slideCount}장` : ""}`}
                  </li>
                ))}
                <li>
                  {outputLabels[mode]} · 읽기 자료 {sourceCount}개
                </li>
              </ul>
              {!!rubric.trim() && (
                <details className="mt-2 border-t border-line pt-1">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm wght-620">
                    반영할 과제 조건 <ChevronDown size={15} aria-hidden />
                  </summary>
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-fg-muted">
                    {rubric.trim()}
                  </p>
                </details>
              )}
            </section>

            <Actions>
              <button type="button" className={secondary} onClick={() => go(1)}>
                과제 조건 수정
              </button>
              <button
                type="button"
                className={primary}
                onClick={submit}
                disabled={!!busy || (mode === "draft" && !canDraft)}
              >
                {mode === "draft" ? "편집할 초안 만들기" : "작성 가이드 만들기"}{" "}
                <ArrowRight size={16} aria-hidden />
              </button>
            </Actions>
          </>
        )}
        {step === 3 && submitted && (
          <>
            <Coach>
              {submitted.topic} · {outputLabels[submitted.outputMode]}
            </Coach>
            {kinds.length > 1 && (
              <fieldset aria-label="결과물 보기" className="mt-4 flex flex-wrap gap-2">
                {kinds.map((kind) => (
                  <button
                    type="button"
                    key={kind}
                    className={activeResult === kind ? primary : secondary}
                    aria-pressed={activeResult === kind}
                    onClick={() => setActiveResult(kind)}
                  >
                    {formats[kind].label} · {formats[kind].file}
                  </button>
                ))}
              </fieldset>
            )}
            <Actions>
              <button type="button" className={secondary} disabled={!!busy} onClick={() => go(2)}>
                작성 요청 수정
              </button>
            </Actions>
          </>
        )}
        {busy && (
          <p role="status" className="mt-4 flex items-center gap-2 text-sm">
            <LoaderCircle className="motion-safe:animate-spin" size={16} aria-hidden />
            {busy}…
          </p>
        )}
        {step >= 1 && !conversationId && projectId && (
          <AssignmentDeadline
            key={projectId}
            projectId={projectId}
            title={title}
            suggestion={findAssignmentDeadline(
              brief?.requirements
                .filter(({ category }) => category === "마감")
                .map(({ quote }) => quote) ?? [],
              pasted,
              noticeDate.current ? new Date(noticeDate.current) : undefined,
            )}
          />
        )}
        {error && (
          <p
            role="alert"
            className="mt-4 whitespace-pre-line break-words text-sm text-[var(--color-urgent-strong)]"
          >
            {error}
          </p>
        )}
      </section>
      {step === 3 && submitted && (
        <div className="space-y-4">
          {kinds.map((kind) => (
            <div key={kind} hidden={activeResult !== kind}>
              <AssignmentResult
                kind={kind}
                jobId={jobs[kind]}
                failure={failures[kind]}
                request={submitted}
                busy={Boolean(busy)}
                ownerId={ownerId}
                onRetry={() => void act("다시 시작 중", () => enqueue(kind, submitted))}
              />
            </div>
          ))}
          {briefThreadId && (
            <a
              href={`/api/tools/conversations/${briefThreadId}/export?tool=assignment`}
              download
              className="inline-flex min-h-11 items-center rounded-lg border border-line px-3 text-sm hover:bg-surface"
            >
              과제 안내 분석 기록 내려받기
            </a>
          )}
          <details className="native-card px-4 py-3 sm:px-5">
            <summary className="min-h-10 cursor-pointer py-2 text-sm wght-700">
              다른 파일 점검
            </summary>
            <SubmissionReviewForm
              key={projectId}
              initialCriteria={submitted.assignmentRubric}
              title={submitted.topic}
            />
          </details>
        </div>
      )}
    </div>
  );
}

function AssignmentResult({
  kind,
  jobId,
  failure,
  request,
  busy,
  onRetry,
  ownerId,
}: {
  ownerId?: string;
  kind: Kind;
  jobId?: string;
  failure?: string;
  request: AssignmentRequest;
  busy: boolean;
  onRetry: () => void;
}) {
  const [reload, setReload] = useState(0);
  const { file, extension } = formats[kind];

  if (failure || !jobId)
    return (
      <section className="native-card p-4 sm:p-5" aria-label={`${file} 결과`}>
        <h3 className="text-sm wght-700">
          {file} {extension}
        </h3>
        <p className="mt-1 text-sm text-fg-muted" role="status">
          {failure ?? "작업을 준비하고 있어요."}
        </p>
        {failure && (
          <button type="button" className={`${secondary} mt-3`} disabled={busy} onClick={onRetry}>
            이 결과물 다시 만들기
          </button>
        )}
      </section>
    );

  return (
    <AssignmentJob
      key={`${jobId}-${reload}`}
      jobId={jobId}
      kind={kind}
      busy={busy}
      request={request}
      ownerId={ownerId}
      onRetry={onRetry}
      onReload={() => setReload((attempt) => attempt + 1)}
    />
  );
}

function AssignmentJob({
  jobId,
  kind,
  request,
  busy,
  onRetry,
  onReload,
  ownerId,
}: {
  ownerId?: string;
  jobId: string;
  kind: Kind;
  request: AssignmentRequest;
  busy: boolean;
  onRetry: () => void;
  onReload: () => void;
}) {
  const { job, error } = useJob(jobId);
  const output = job?.status === "done" ? job.result?.output : null;

  if (output) {
    const topic = request.topic;
    const assignment = {
      jobId,
      criteria: request.assignmentRubric,
      sources: request.workspaceSources,
      materialIds: request.materialIds,
    };
    const result =
      kind === "report" ? (
        <ReportStructureResultCard
          output={output as ReportStructureOutputT}
          topic={topic}
          reportType={request.reportType}
          targetPages={request.targetPages}
          audience="교수님"
          outputMode={request.outputMode}
          assignment={assignment}
          draftKey={ownerId ? assignmentStorageKey(ownerId, `job:${jobId}`) : undefined}
          syncOwnerId={ownerId}
        />
      ) : (
        <PresentationResultCard
          output={output as PresentationOutputT}
          topic={topic}
          durationMin={request.durationMin}
          audience="교수님"
          goal="이해"
          outputMode={request.outputMode}
          assignment={assignment}
          draftKey={ownerId ? assignmentStorageKey(ownerId, `job:${jobId}`) : undefined}
          syncOwnerId={ownerId}
        />
      );
    return (
      <div className="space-y-3">
        {result}
        <a
          href={`/api/tools/conversations/${jobId}/export?tool=assignment`}
          download
          className="inline-flex min-h-11 items-center rounded-lg border border-line px-3 text-sm hover:bg-surface"
        >
          {formats[kind].file} AI 사용 기록 내려받기
        </a>
      </div>
    );
  }

  const { file, extension } = formats[kind];
  const stopped = job?.status === "error" || job?.status === "cancelled";
  const status = stopped
    ? (job.errorMessage ?? "생성을 완료하지 못했어요.")
    : error || job?.status === "done"
      ? "저장된 작업 상태를 불러오지 못했어요."
      : job?.status === "running"
        ? "요청과 읽기 자료를 바탕으로 작성 중이에요."
        : "작업을 기다리고 있어요.";

  return (
    <section className="native-card p-4 sm:p-5" aria-label={`${file} 결과`}>
      <h3 className="text-sm wght-700">
        {file} {extension}
      </h3>
      <p className="mt-1 flex items-center gap-2 break-words text-sm text-fg-muted" role="status">
        {!error && !stopped && job?.status !== "done" && (
          <LoaderCircle className="motion-safe:animate-spin" size={14} aria-hidden />
        )}
        {status}
      </p>
      {stopped ? (
        <button type="button" className={`${secondary} mt-3`} disabled={busy} onClick={onRetry}>
          이 결과물 다시 만들기
        </button>
      ) : (
        (error || job?.status === "done") && (
          <button type="button" className={`${secondary} mt-3`} onClick={onReload}>
            상태 다시 확인
          </button>
        )
      )}
    </section>
  );
}

function Choice({
  active,
  onClick,
  icon,
  label,
  detail,
}: {
  active: boolean;
  onClick: () => void;
  icon?: ReactNode;
  label: string;
  detail: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className="flex min-h-[60px] min-w-0 items-center gap-2.5 rounded-lg border border-line-strong bg-bg px-3 py-2.5 text-left text-fg hover:bg-surface-strong aria-pressed:border-accent aria-pressed:bg-[var(--color-apple-action-soft)]"
    >
      {icon && <span className="shrink-0 text-accent">{icon}</span>}
      <span className="min-w-0 flex-1">
        <span className="block break-keep text-sm wght-700">{label}</span>
        <span className="block break-words text-xs leading-relaxed text-fg-muted">{detail}</span>
      </span>
      {active && <Check size={16} className="shrink-0 text-accent" aria-hidden />}
    </button>
  );
}

function Coach({ children }: { children: ReactNode }) {
  return (
    <p className="mt-3 max-w-[64ch] whitespace-pre-line rounded-2xl rounded-tl-sm bg-[var(--color-apple-pearl)] px-4 py-3 text-[14px] leading-relaxed">
      {children}
    </p>
  );
}

function Actions({ children }: { children: ReactNode }) {
  return <div className="mt-5 flex flex-wrap items-center gap-2">{children}</div>;
}

function AttachmentButton({
  title,
  description,
  disabled,
  onSelect,
}: {
  title: string;
  description: string;
  disabled: boolean;
  onSelect: (files: FileList | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="min-w-0">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="application/pdf,.pdf"
        aria-label={title}
        hidden
        onChange={(event) => {
          onSelect(event.currentTarget.files);
          event.currentTarget.value = "";
        }}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        className="flex w-full items-center gap-3 rounded-xl border border-dashed border-[var(--color-apple-hairline)] p-3.5 text-left hover:border-[var(--color-apple-action)] focus-visible:outline-2 disabled:opacity-50"
      >
        <Paperclip size={18} className="shrink-0" aria-hidden />
        <span>
          <span className="block text-sm wght-620">{title} 첨부</span>
          <span className="mt-0.5 block text-xs text-[var(--color-apple-muted)]">
            {description} · 파일당 4MB
          </span>
        </span>
      </button>
    </div>
  );
}
