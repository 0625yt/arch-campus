"use client";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardList,
  PencilLine,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/modal";
import { QuizCompositionEditor } from "@/components/quiz-composition-editor";
import { clientErrorMessage } from "@/lib/client-error";
import {
  ANSWER_FORMATS,
  CourseExamProfile,
  type CourseExamProfileT,
  type ExamItemT,
  type ExamMaterial,
  effectiveExamComposition,
  emptyExamProfile,
  examCoverage,
  matchExamMaterials,
  parseExamInstructions,
} from "@/lib/course-exam";
import { instructionHighlights } from "@/lib/exam-instructions";
import { useJob } from "@/lib/hooks/use-job";
import { KIND_LABELS, QUIZ_KINDS, resolveQuizComposition } from "@/lib/quiz-composition";
import type { PlanReviewT } from "@/lib/services/exam-plan";
import styles from "./exam.module.css";
import { AssessmentBlueprint, ItemAssessmentFields, MaterialMetadata } from "./exam-details";
import { ExamScope } from "./exam-scope";
import { ExamWeaknesses } from "./exam-weaknesses";
import { InstructionReview } from "./instruction-review";

export type NextExam = { title: string; dday: number; when: string };

export function ExamEditor({
  courseId,
  courseName,
  nextExam = null,
}: {
  courseId: string;
  courseName: string;
  nextExam?: NextExam | null;
}) {
  const router = useRouter();
  const search = useSearchParams();
  const examId = search.get("examId");
  const profileUrl = `/api/courses/${courseId}/exam-profile${examId ? `?examId=${examId}` : ""}`;
  const draftKey = `arch-exam-instructions:${courseId}:${examId ?? "default"}`;
  const [exams, setExams] = useState<Array<{ id: string; name: string }>>([]);
  const [newExamName, setNewExamName] = useState("");
  const [analysisPending, setAnalysisPending] = useState(false);
  const [review, setReview] = useState<{ reviewId: string; report: PlanReviewT } | null>(null);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [selectedNumbers, setSelectedNumbers] = useState<number[]>([]);
  const [fresh, setFresh] = useState(false);
  const [profile, setProfile] = useState<CourseExamProfileT>(emptyExamProfile);
  const [saved, setSaved] = useState("");
  const [baseMaterials, setMaterials] = useState<ExamMaterial[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [examError, setExamError] = useState("");
  const [busy, setBusy] = useState(false);
  const [compositionPending, setCompositionPending] = useState(false);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [message, setMessage] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [instructionText, setInstructionText] = useState("");
  const [showImport, setShowImport] = useState(true);
  const [panel, setPanel] = useState<"settings" | "practice" | null>(null);
  const settingsRef = useRef<HTMLElement>(null);
  const manualDetailsRef = useRef<HTMLDetailsElement>(null);
  const [allowPartial, setAllowPartial] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const { job, error: jobError } = useJob(jobId);
  const dirty = JSON.stringify(profile) !== saved;
  const needsImport = instructionText.trim() !== profile.professorInstructions.trim();
  const composition = effectiveExamComposition(profile);
  const resolvedComposition = composition ? resolveQuizComposition(composition) : null;
  const hasSettings = hasExamConditions(profile, Boolean(examId)) || dirty;
  const compositionInvalid =
    compositionPending ||
    !!(profile.questionComposition && !resolveQuizComposition(profile.questionComposition).ok) ||
    !!(profile.examComposition && !resolveQuizComposition(profile.examComposition).ok);
  const materials = baseMaterials.map((m) => {
    const tag = profile.materialTags.find((t) => t.materialId === m.id);
    return tag ? { ...m, week: tag.week, unit: tag.unit, version: tag.version } : m;
  });
  const coverage = examCoverage(profile, materials);
  const selectedScope = profile.scopeMaterialIds ?? [];
  const scopeReady =
    selectedScope.length > 0 &&
    selectedScope.every((id) => materials.some((m) => m.id === id && m.readable));
  const scopeActions = !profile.items.length && selectedScope.length > 0 && !needsImport;
  const scopeHref = `/dashboard/quiz?examCourse=${courseId}${examId ? `&examId=${examId}` : ""}`;
  const working =
    busy ||
    (jobId !== null &&
      !jobError &&
      !["done", "error", "cancelled"].includes(job?.status ?? "pending"));
  const canCloseImport = hasSettings && !analysisPending && !working;
  function updateInstructionDraft(text: string) {
    setInstructionText(text);
    try {
      if (text === profile.professorInstructions) sessionStorage.removeItem(draftKey);
      else sessionStorage.setItem(draftKey, text);
    } catch {
      // Storage can be disabled, but the editor still accepts text.
    }
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: The retry button reloads the same profile URL.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPanel(null);
    setLoadError("");
    setExamError("");
    setReview(null);
    setReviewConfirmed(false);
    setSelectedNumbers([]);
    setJobId(null);
    setError("");
    setSaveError("");
    setAnalysisPending(false);
    setCompositionPending(false);
    setAllowPartial(false);
    setWarnings([]);
    setMessage("");
    fetch(profileUrl, { cache: "no-store" })
      .then(async (r) => {
        const b = await r.json();
        if (!r.ok || !b.ok) throw new Error(b.error ?? "설정을 불러오지 못했어요.");
        if (!cancelled) {
          setProfile(b.profile);
          setSaved(JSON.stringify(b.profile));
          let draft: string | null = null;
          try {
            draft = sessionStorage.getItem(draftKey);
          } catch {
            // The saved profile remains available when storage is disabled.
          }
          setInstructionText(draft ?? b.profile.professorInstructions);
          setShowImport(draft !== null || !hasExamConditions(b.profile, Boolean(examId)));
          setMaterials(b.materials);
        }
      })
      .catch((e) => {
        if (!cancelled) setLoadError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profileUrl, examId, loadAttempt, draftKey]);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/courses/${courseId}/exam-sets`, { cache: "no-store" })
      .then(async (r) => {
        const b = await r.json();
        if (!r.ok || !b.ok) throw new Error(b.error ?? "시험 목록을 불러오지 못했어요.");
        if (!cancelled) setExams(b.exams);
      })
      .catch((e) => {
        if (!cancelled) setExamError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [courseId]);
  useEffect(() => {
    if (job?.status === "done" && typeof job.result?.quizId === "string")
      router.push(`/dashboard/quiz/${job.result.quizId}`);
    if (job?.status === "error" || job?.status === "cancelled")
      setError(job.errorMessage ?? "생성을 완료하지 못했어요.");
  }, [job, router]);
  useEffect(() => {
    if (jobError)
      setError("진행 상황을 불러오지 못했어요. 새로고침하면 결과를 다시 확인할 수 있어요.");
  }, [jobError]);

  const change = (patch: Partial<CourseExamProfileT>) => {
    setProfile((p) => ({ ...p, ...patch }));
    setMessage("");
    setSaveError("");
    setAllowPartial(false);
    setReview(null);
    setReviewConfirmed(false);
  };
  const editItem = (index: number, patch: Partial<ExamItemT>) =>
    change({ items: profile.items.map((i, n) => (n === index ? { ...i, ...patch } : i)) });
  async function save() {
    setBusy(true);
    setSaveError("");
    try {
      const valid = CourseExamProfile.safeParse(profile);
      if (!valid.success) throw new Error(valid.error.issues[0]?.message ?? "설정을 확인해주세요.");
      const r = await fetch(profileUrl, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(profile),
      });
      const b = await r.json();
      if (!r.ok || !b.ok) throw new Error(b.error ?? "저장하지 못했어요.");
      setProfile(b.profile);
      setSaved(JSON.stringify(b.profile));
      try {
        sessionStorage.removeItem(draftKey);
      } catch {
        // The server save already succeeded.
      }
      if (examId) {
        setExams((previous) =>
          previous.map((exam) =>
            exam.id === examId ? { ...exam, name: b.profile.examName } : exam,
          ),
        );
      }
      setMessage("시험 설정을 저장했어요.");
    } catch (e) {
      setSaveError(clientErrorMessage(e, "저장하지 못했어요."));
    } finally {
      setBusy(false);
    }
  }
  async function generate() {
    setBusy(true);
    setError("");
    setJobId(null);
    try {
      const r = await fetch(`/api/courses/${courseId}/exam-practice`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          revision: profile.revision,
          allowPartial,
          examId,
          reviewId: review?.reviewId,
          selectedNumbers: selectedNumbers.length ? selectedNumbers : undefined,
          fresh,
        }),
      });
      const b = await r.json();
      if (!r.ok || !b.ok) throw new Error(b.error ?? "생성을 시작하지 못했어요.");
      setJobId(b.jobId);
    } catch (e) {
      setError(clientErrorMessage(e, "생성을 시작하지 못했어요."));
    } finally {
      setBusy(false);
    }
  }
  const heading = (
    <header className={styles.hero}>
      <Link className={styles.backLink} href={`/dashboard/study/${courseId}`}>
        <ArrowLeft size={16} aria-hidden /> <span>{courseName}</span>
      </Link>
      <div className={styles.pageTitle}>
        <h1>시험 준비{examId && !loading ? <span>{profile.examName}</span> : null}</h1>
        {!loading && !loadError && (
          <button
            type="button"
            className={styles.moreButton}
            aria-label="상세 설정"
            aria-haspopup="dialog"
            disabled={analysisPending || working}
            onClick={() => setPanel("settings")}
          >
            <SlidersHorizontal size={17} aria-hidden /> <span>설정</span>
          </button>
        )}
      </div>
      <ExamCountdown nextExam={nextExam} />
      {!loading && !loadError && (
        <ExamProgress
          noticeDone={hasSettings && !needsImport && !dirty}
          scopeDone={scopeReady}
          practiceHref={scopeReady && !dirty && !needsImport ? scopeHref : null}
        />
      )}
    </header>
  );
  if (loading || loadError) {
    return (
      <div className={styles.editor}>
        {heading}
        <section className={`${styles.section} ${styles.card}`}>
          {loading ? (
            <p role="status">시험 설정을 불러오고 있어요…</p>
          ) : (
            <>
              <p role="alert" className={styles.error}>
                {loadError}
              </p>
              <button type="button" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>
                다시 불러오기
              </button>
            </>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className={styles.editor} data-exam-editor>
      {heading}
      <InstructionReview
        key={examId ?? "default"}
        courseId={courseId}
        text={instructionText}
        editing={showImport}
        materials={materials}
        disabled={working}
        onTextChange={updateInstructionDraft}
        onPendingChange={setAnalysisPending}
        settingsRef={settingsRef}
        sourceHeader={
          <div className={styles.cardHeader}>
            <h2 id="exam-instructions-title">교수님 공지 원문</h2>
            {showImport && canCloseImport && (
              <button
                type="button"
                className={styles.quietButton}
                onClick={() => {
                  updateInstructionDraft(profile.professorInstructions);
                  setWarnings([]);
                  setShowImport(false);
                }}
              >
                취소
              </button>
            )}
            {!showImport && (
              <button
                type="button"
                className={styles.quietButton}
                disabled={working}
                onClick={() => setShowImport(true)}
              >
                {instructionText ? "공지 수정" : "공지 입력"}
              </button>
            )}
          </div>
        }
        settingsStatus={
          hasSettings && (
            <span className={styles.state} data-dirty={dirty || needsImport}>
              {!dirty && !needsImport && <Check size={14} aria-hidden />}
              {needsImport ? "다시 분석 필요" : dirty ? "저장 전" : "저장됨"}
            </span>
          )
        }
        settings={(preview) => {
          const highlights = preview ? instructionHighlights(preview) : profile.noticeHighlights;
          const time = preview ? preview.timeMinutes : profile.timeMinutes;
          const points = preview ? preview.totalPoints : profile.totalPoints;
          const formatComposition = preview
            ? preview.compositionBasis === "questions" && preview.composition
              ? resolveQuizComposition(preview.composition)
              : null
            : resolvedComposition;
          const format =
            highlights?.format ||
            (formatComposition?.ok
              ? QUIZ_KINDS.filter((kind) => formatComposition.counts[kind] > 0)
                  .map((kind) => `${KIND_LABELS[kind]} ${formatComposition.counts[kind]}문항`)
                  .join(" · ")
              : "");
          return (
            <>
              <dl className={styles.defaultSettings}>
                <SettingValue label="시험 범위" value={highlights?.scope} />
                <SettingValue label="출제 포인트" value={highlights?.focus} />
                <SettingValue label="문제 형식" value={format} />
                <SettingValue
                  compact
                  label="시험 시간"
                  value={time === null ? null : `${time}분`}
                />
                <SettingValue
                  compact
                  label="총점"
                  value={points === null ? null : `총 ${points}점`}
                />
                {!preview &&
                  !highlights?.scope &&
                  !highlights?.focus &&
                  (profile.defaultRequest || profile.examRequest || profile.items.length > 0) && (
                    <SettingValue
                      label="출제 안내"
                      value={
                        <ExamRequestPreview
                          requests={
                            profile.defaultRequest || profile.examRequest
                              ? [profile.examRequest, profile.defaultRequest]
                              : profile.items.map((item) => item.sourceRequirement)
                          }
                        />
                      }
                    />
                  )}
              </dl>
              {!preview && hasSettings && (
                <div className={styles.cardFooter}>
                  {!scopeActions && message && (
                    <p role="status" className={styles.muted}>
                      {message}
                    </p>
                  )}
                  {!scopeActions && saveError && (
                    <p role="alert" className={styles.error}>
                      {saveError}
                    </p>
                  )}
                  {dirty && !scopeActions && (
                    <button
                      type="button"
                      className={styles.primary}
                      disabled={
                        working ||
                        analysisPending ||
                        needsImport ||
                        warnings.length > 0 ||
                        compositionInvalid
                      }
                      onClick={save}
                    >
                      설정 저장 <Check size={17} aria-hidden />
                    </button>
                  )}
                  {!dirty && !needsImport && profile.items.length > 0 && (
                    <button
                      type="button"
                      className={styles.primary}
                      onClick={() => setPanel("practice")}
                    >
                      연습 문제 준비하기 <ArrowRight size={16} aria-hidden />
                    </button>
                  )}
                  {!dirty && !needsImport && !profile.items.length && !materials.length && (
                    <Link
                      className={styles.primaryLink}
                      href={`/dashboard/study/${courseId}#upload-zone`}
                    >
                      수업 자료 추가 <ArrowRight size={16} aria-hidden />
                    </Link>
                  )}
                </div>
              )}
            </>
          );
        }}
        onApply={(patch, text) => {
          change({
            professorInstructions: text,
            noticeHighlights: patch.noticeHighlights,
            scopeMaterialIds:
              patch.noticeHighlights.scope === profile.noticeHighlights?.scope ? selectedScope : [],
            items: patch.items.length ? patch.items : profile.items,
            totalPoints: patch.totalPoints ?? profile.totalPoints,
            timeMinutes: patch.timeMinutes ?? profile.timeMinutes,
            ...(examId
              ? {
                  examRequest: patch.examRequest || profile.examRequest,
                  examComposition: patch.examComposition ?? profile.examComposition,
                }
              : {
                  defaultRequest: patch.examRequest || profile.defaultRequest,
                  ...(patch.examComposition
                    ? { questionComposition: patch.examComposition, examComposition: null }
                    : {}),
                }),
          });
          updateInstructionDraft(text);
          setShowImport(false);
          setWarnings([]);
          setError("");
          requestAnimationFrame(() => {
            settingsRef.current?.focus({ preventScroll: true });
            settingsRef.current?.scrollIntoView({ block: "nearest" });
          });
        }}
      />
      {hasSettings &&
        (materials.length > 0 || profile.items.length > 0 || selectedScope.length > 0) && (
          <ExamScope
            courseId={courseId}
            profile={profile}
            materials={materials}
            disabled={working || analysisPending}
            onSelect={(scopeMaterialIds) => change({ scopeMaterialIds })}
            actions={
              scopeActions ? (
                <>
                  {message && (
                    <p role="status" className={styles.muted}>
                      {message}
                    </p>
                  )}
                  {saveError && (
                    <p role="alert" className={styles.error}>
                      {saveError}
                    </p>
                  )}
                  {dirty ? (
                    <button
                      type="button"
                      className={styles.primary}
                      disabled={
                        working || analysisPending || warnings.length > 0 || compositionInvalid
                      }
                      onClick={save}
                    >
                      설정 저장 <Check size={17} aria-hidden />
                    </button>
                  ) : scopeReady ? (
                    <Link className={styles.primaryLink} href={scopeHref}>
                      연결 자료로 연습 문제 만들기 <ArrowRight size={16} aria-hidden />
                    </Link>
                  ) : null}
                </>
              ) : undefined
            }
            onEditItems={() => {
              setPanel("settings");
              requestAnimationFrame(() => {
                const details = manualDetailsRef.current;
                if (!details) return;
                details.open = true;
                details.querySelector("summary")?.focus();
              });
            }}
          />
        )}
      <Modal
        open={panel === "settings"}
        onClose={() => {
          setPanel(null);
          setCompositionPending(false);
          if (dirty && !needsImport && !warnings.length) setShowImport(false);
        }}
        title="상세 설정"
        size="lg"
        initialFocus="dialog"
      >
        <div className={styles.secondaryScreen}>
          <section className={`${styles.section} ${styles.examPicker}`} aria-label="편집할 시험">
            <label>
              <span>시험 선택</span>
              <select
                value={examId ?? ""}
                disabled={working || dirty || needsImport || analysisPending}
                onChange={(e) =>
                  router.replace(
                    `/dashboard/study/${courseId}/exam${e.target.value ? `?examId=${e.target.value}` : ""}`,
                  )
                }
              >
                <option value="">{examId ? "기본 시험" : profile.examName}</option>
                {exams.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
            <details className={styles.examManage}>
              <summary>
                시험 관리 <ChevronDown size={15} aria-hidden />
              </summary>
              <div className={styles.manageFields}>
                <label>
                  현재 시험 이름
                  <input
                    value={profile.examName}
                    maxLength={80}
                    disabled={working}
                    onChange={(e) => change({ examName: e.target.value })}
                  />
                </label>
                <div className={styles.row}>
                  <label className={styles.grow}>
                    새 시험 이름
                    <input
                      value={newExamName}
                      maxLength={80}
                      disabled={working}
                      onChange={(e) => setNewExamName(e.target.value)}
                      placeholder="예: 2026년 2학기 중간고사"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={
                      working || dirty || needsImport || analysisPending || !newExamName.trim()
                    }
                    onClick={async () => {
                      setBusy(true);
                      setExamError("");
                      try {
                        const r = await fetch(`/api/courses/${courseId}/exam-sets`, {
                          method: "POST",
                          headers: { "content-type": "application/json" },
                          body: JSON.stringify({ name: newExamName.trim() }),
                        });
                        const b = await r.json();
                        if (!r.ok || !b.ok) throw new Error(b.error ?? "시험을 만들지 못했어요.");
                        setExams((old) => [...old, { id: b.examId, name: newExamName.trim() }]);
                        setNewExamName("");
                        router.replace(`/dashboard/study/${courseId}/exam?examId=${b.examId}`);
                      } catch (e) {
                        setExamError(clientErrorMessage(e, "시험을 추가하지 못했어요."));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <Plus size={16} aria-hidden /> 시험 추가
                  </button>
                </div>
              </div>
            </details>
            {examError && (
              <p role="alert" className={styles.error}>
                {examError}
              </p>
            )}
          </section>
          <details
            className={`${styles.section} ${styles.disclosure} ${styles.card} ${styles.manualCard}`}
          >
            <summary>
              <PencilLine size={17} aria-hidden /> 조건 직접 입력·수정{" "}
              <ChevronDown size={16} aria-hidden />
            </summary>
            {showImport && (
              <details className={styles.disclosure}>
                <summary>번호가 붙은 문항표 가져오기</summary>
                <p>번호. 문항 (배점) - 범위 형식의 안내는 바로 문항표에 옮길 수 있어요.</p>
                <button
                  type="button"
                  disabled={working || analysisPending || !instructionText.trim()}
                  onClick={() => {
                    try {
                      const parsed = parseExamInstructions(instructionText, materials);
                      setWarnings(parsed.warnings);
                      if (parsed.items.length) {
                        change({
                          professorInstructions: instructionText,
                          noticeHighlights: undefined,
                          items: parsed.items,
                          totalPoints: parsed.totalPoints ?? profile.totalPoints,
                        });
                      }
                    } catch {
                      setWarnings(["문항 번호, 배점, 범위가 입력 형식에 맞는지 확인해 주세요."]);
                    }
                  }}
                >
                  안내문을 문항표로 정리
                </button>
                {warnings.length > 0 && (
                  <aside className={styles.notice}>
                    <ul>
                      {warnings.map((warning) => (
                        <li key={warning}>{warning}</li>
                      ))}
                    </ul>
                    <button type="button" onClick={() => setWarnings([])}>
                      확인했어요
                    </button>
                  </aside>
                )}
              </details>
            )}
            <h3>기본 요청</h3>
            <label htmlFor="exam-default">
              추가 요청 <span>선택 · 최대 2,000자</span>
            </label>
            <textarea
              id="exam-default"
              rows={3}
              maxLength={2000}
              value={profile.defaultRequest}
              disabled={working || !!examId}
              onChange={(e) =>
                change({ defaultRequest: e.target.value, noticeHighlights: undefined })
              }
              placeholder="예: 단순 암기보다 지문에 적용하는 문제를 만들고, 헷갈리는 개념의 차이를 설명해주세요."
            />
            {examId && <p>과목 공통 요청은 ‘기본 시험’에서 수정합니다.</p>}
            <label>
              이번 시험만의 추가 요청
              <textarea
                rows={3}
                value={profile.examRequest}
                maxLength={2000}
                disabled={working}
                onChange={(e) =>
                  change({ examRequest: e.target.value, noticeHighlights: undefined })
                }
              />
            </label>
            <label>
              시험 시간 (분)
              <input
                type="number"
                min={1}
                max={600}
                value={profile.timeMinutes ?? ""}
                disabled={working}
                onChange={(e) =>
                  change({ timeMinutes: e.target.value ? Number(e.target.value) : null })
                }
              />
            </label>
            <h3>문제 생성 기본 구성</h3>
            <p>
              {examId
                ? "이 시험을 선택한 문제 만들기에 적용합니다. 구성을 해제하면 과목 공통 구성을 불러옵니다."
                : "과목의 문제 만들기에 적용합니다."}{" "}
              아래 교수님 문항표로 출제할 때는 표에 지정된 문항별 유형이 우선합니다.
            </p>
            <QuizCompositionEditor
              value={examId ? profile.examComposition : profile.questionComposition}
              disabled={working}
              onChange={(value) =>
                change(examId ? { examComposition: value } : { questionComposition: value })
              }
              onPendingChange={setCompositionPending}
            />
            {!profile.items.length &&
              (profile.examComposition || profile.questionComposition) &&
              !dirty &&
              !compositionInvalid &&
              scopeReady && (
                <p className="mt-4">
                  <Link href={scopeHref}>유형별 구성으로 자유 연습하기</Link>
                </p>
              )}
          </details>
          <details
            ref={manualDetailsRef}
            className={`${styles.section} ${styles.disclosure} ${styles.card} ${styles.manualCard}`}
          >
            <summary>
              <ClipboardList size={17} aria-hidden /> 문항별 출제 조건{" "}
              <ChevronDown size={16} aria-hidden />
            </summary>
            <div className={styles.heading}>
              <p className={styles.muted}>
                문항을 눌러 배점, 답안 형식, 연결 자료를 수정할 수 있어요.
              </p>
              <label>
                안내문 총점{" "}
                <input
                  aria-label="안내문 총점"
                  type="number"
                  min={0.5}
                  max={1000}
                  step={0.5}
                  value={profile.totalPoints ?? ""}
                  disabled={working}
                  onChange={(e) =>
                    change({ totalPoints: e.target.value ? Number(e.target.value) : null })
                  }
                />
              </label>
            </div>
            <MaterialMetadata
              materials={materials}
              tags={profile.materialTags}
              disabled={working}
              onChange={(materialTags) => change({ materialTags })}
            />
            {profile.items.map((item, index) => (
              <details data-exam-item key={item.id ?? item.number} className={styles.compactItem}>
                <summary>
                  <strong>
                    {item.number}번 · {item.label || "평가 내용 입력"}
                  </strong>
                  <span>
                    {[
                      `${item.points}점`,
                      ANSWER_FORMATS[item.answerFormat],
                      item.sourceRequirement || "범위 입력",
                      coverage.missing.some((i) => i.number === item.number)
                        ? "자료 확인 필요"
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </summary>
                <fieldset className={`${styles.item} ${styles.fields}`} disabled={working}>
                  <legend className="sr-only">{item.number}번 조건 편집</legend>
                  <div className={styles.row}>
                    <label>
                      번호
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={item.number}
                        onChange={(e) => editItem(index, { number: Number(e.target.value) })}
                      />
                    </label>
                    <label className={styles.grow}>
                      평가할 내용
                      <input
                        maxLength={300}
                        value={item.label}
                        onChange={(e) => editItem(index, { label: e.target.value })}
                      />
                    </label>
                    <label>
                      배점
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        max={100}
                        value={item.points}
                        onChange={(e) => editItem(index, { points: Number(e.target.value) })}
                      />
                    </label>
                    <label>
                      답안 형식
                      <select
                        value={item.answerFormat}
                        onChange={(e) =>
                          editItem(index, {
                            answerFormat: e.target.value as ExamItemT["answerFormat"],
                          })
                        }
                      >
                        {Object.entries(ANSWER_FORMATS).map(([v, label]) => (
                          <option key={v} value={v}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <label>
                    지정된 범위
                    <input
                      value={item.sourceRequirement}
                      maxLength={300}
                      onChange={(e) => editItem(index, { sourceRequirement: e.target.value })}
                    />
                  </label>
                  <details open={item.materialIds.length === 0}>
                    <summary>연결 자료 {item.materialIds.length}개 · 확인 / 변경</summary>
                    {materials.length === 0 && <p>먼저 과목에 자료를 올려주세요.</p>}
                    {materials.map((m) => (
                      <label key={m.id} className={styles.check}>
                        <input
                          type="checkbox"
                          checked={item.materialIds.includes(m.id)}
                          onChange={(e) =>
                            editItem(index, {
                              materialIds: e.target.checked
                                ? [...item.materialIds, m.id]
                                : item.materialIds.filter((id) => id !== m.id),
                              sourceRanges: e.target.checked
                                ? item.sourceRanges
                                : item.sourceRanges.filter((r) => r.materialId !== m.id),
                            })
                          }
                        />
                        {m.title}
                        {!m.readable && " (본문 확인 필요)"}
                      </label>
                    ))}
                    {item.materialIds.some((id) => !materials.some((m) => m.id === id)) && (
                      <button
                        type="button"
                        onClick={() =>
                          editItem(index, {
                            materialIds: item.materialIds.filter((id) =>
                              materials.some((m) => m.id === id),
                            ),
                          })
                        }
                      >
                        삭제·이동된 자료 연결 해제
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        editItem(index, {
                          materialIds: matchExamMaterials(item.sourceRequirement, materials),
                        })
                      }
                    >
                      범위 이름으로 다시 연결
                    </button>
                  </details>
                  <ItemAssessmentFields
                    item={item}
                    materials={materials}
                    onChange={(patch) => editItem(index, patch)}
                  />
                  <button
                    type="button"
                    className={styles.remove}
                    onClick={() => change({ items: profile.items.filter((_, n) => n !== index) })}
                  >
                    {item.number}번 삭제
                  </button>
                </fieldset>
              </details>
            ))}
            <button
              type="button"
              disabled={working || profile.items.length >= 12}
              onClick={() =>
                change({
                  items: [
                    ...profile.items,
                    {
                      scenario: "",
                      sourceRanges: [],
                      cognitiveLevel: "understand",
                      topic: "",
                      rubric: [],
                      rubricOrigin: "practice",
                      id: crypto.randomUUID(),
                      number: Math.max(0, ...profile.items.map((i) => i.number)) + 1,
                      label: "",
                      points: 1,
                      sourceRequirement: "",
                      materialIds: [],
                      answerFormat: "short",
                    },
                  ],
                })
              }
            >
              문항 직접 추가
            </button>
          </details>
        </div>
      </Modal>
      <Modal
        open={panel === "practice"}
        onClose={() => setPanel(null)}
        title="연습 문제 준비"
        size="lg"
        initialFocus="dialog"
      >
        {profile.items.length > 0 && (
          <div className={styles.section}>
            <p>
              배점 합계 {coverage.sum} / {profile.totalPoints ?? "미정"}점 · 준비된 범위{" "}
              {coverage.ready.length}/{profile.items.length}문항, {coverage.points}점
            </p>
            {profile.items.length > 0 && !coverage.validTotal && (
              <p className={styles.error}>문항별 배점 합계와 안내문 총점을 맞춰주세요.</p>
            )}
            {coverage.missing.length > 0 && (
              <div className={styles.notice}>
                <p>아래 문항에 연결할 자료를 확인해 주세요.</p>
                <ul>
                  {coverage.missing.map((i) => (
                    <li key={i.number}>
                      {i.number}번 {i.label} ({i.points}점) — {i.sourceRequirement}
                    </li>
                  ))}
                </ul>
                <Link href={`/dashboard/study/${courseId}#upload-zone`}>이 과목에 자료 추가</Link>
                {coverage.ready.length > 0 && (
                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      checked={allowPartial}
                      disabled={working}
                      onChange={(e) => setAllowPartial(e.target.checked)}
                    />
                    준비된 {coverage.ready.length}문항·{coverage.points}점 범위만 연습하기
                  </label>
                )}
              </div>
            )}
            <AssessmentBlueprint profile={profile} />
            <button
              type="button"
              disabled={
                working ||
                dirty ||
                analysisPending ||
                needsImport ||
                warnings.length > 0 ||
                !profile.items.length ||
                !coverage.validTotal ||
                profile.revision < 1
              }
              onClick={async () => {
                setBusy(true);
                setError("");
                setReviewConfirmed(false);
                try {
                  const r = await fetch(`/api/courses/${courseId}/exam-plan`, {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ revision: profile.revision, examId }),
                  });
                  const b = await r.json();
                  if (!r.ok || !b.ok) throw new Error(b.error ?? "자료 범위 검토 실패");
                  setReview({ reviewId: b.reviewId, report: b.report });
                  setSelectedNumbers([]);
                } catch (e) {
                  setError(clientErrorMessage(e, "자료를 확인하지 못했어요."));
                } finally {
                  setBusy(false);
                }
              }}
            >
              저장한 조건과 자료 범위 검토
            </button>
            {review && (
              <div className={styles.notice} data-exam-preflight>
                <h3>출제 전 자료 검토 결과</h3>
                <p>
                  자료 연결과 본문 근거를 검토한 결과입니다. 수식·표·OCR 표현이 원문과 같은지도
                  확인해주세요.
                </p>
                <ul>
                  {review.report.rows.map((row) => (
                    <li key={row.number}>
                      <strong>
                        {row.number}번 ·{" "}
                        {row.status === "supported"
                          ? "근거 확인"
                          : row.status === "partial"
                            ? "일부 확인·보완 필요"
                            : "자료 필요"}
                      </strong>{" "}
                      — {row.reason}
                      {row.quote && <blockquote className="my-2 text-sm">“{row.quote}”</blockquote>}
                      {row.status === "supported" && (
                        <label className={styles.check}>
                          <input
                            type="checkbox"
                            checked={selectedNumbers.includes(row.number)}
                            disabled={working}
                            onChange={(e) =>
                              setSelectedNumbers((old) =>
                                e.target.checked
                                  ? [...old, row.number]
                                  : old.filter((n) => n !== row.number),
                              )
                            }
                          />
                          이 문항을 골라 연습하기
                        </label>
                      )}
                    </li>
                  ))}
                </ul>
                <p>선택한 문항이 없으면 근거를 확인한 전체 범위로 연습합니다.</p>
                <ExamWeaknesses
                  courseId={courseId}
                  examId={examId}
                  available={review.report.rows
                    .filter((r) => r.status === "supported")
                    .map((r) => r.number)}
                  disabled={working}
                  onSelect={(numbers) => {
                    setSelectedNumbers(numbers);
                    setFresh(true);
                  }}
                />
                {review.report.rows.some((r) => r.status !== "supported") && (
                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      checked={allowPartial}
                      disabled={working}
                      onChange={(e) => setAllowPartial(e.target.checked)}
                    />
                    자료가 확인된 범위만 연습하고 나머지는 제외하기
                  </label>
                )}
                <label className={styles.check}>
                  <input
                    type="checkbox"
                    checked={reviewConfirmed}
                    disabled={working}
                    onChange={(e) => setReviewConfirmed(e.target.checked)}
                  />
                  시험 조건·페이지 범위·검토 결과를 확인했습니다.
                </label>
                <label className={styles.check}>
                  <input
                    type="checkbox"
                    checked={fresh}
                    disabled={working}
                    onChange={(e) => setFresh(e.target.checked)}
                  />
                  이전에 통과한 문항을 재사용하지 않고 새로운 문제 만들기
                </label>
                <p>
                  설정이나 자료가 바뀌면 다시 검토합니다. 재시도 시에는 이미 검수를 통과한 동일
                  조건의 문항을 재사용해 중복 생성을 줄입니다.
                </p>
              </div>
            )}
            {error && (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            )}
            {working && (
              <p role="status">
                {job?.checkpointMessage ||
                  "요청을 처리하고 있어요. 생성에는 몇 분이 걸릴 수 있어요."}
              </p>
            )}
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.primary}
                disabled={
                  working ||
                  compositionInvalid ||
                  analysisPending ||
                  !reviewConfirmed ||
                  !review ||
                  dirty ||
                  needsImport ||
                  warnings.length > 0 ||
                  !profile.items.length ||
                  !coverage.validTotal ||
                  !coverage.ready.length ||
                  (coverage.missing.length > 0 && !allowPartial) ||
                  (!!review?.report.rows.some((r) => r.status !== "supported") &&
                    !allowPartial &&
                    selectedNumbers.length === 0) ||
                  !review?.report.rows.some((r) => r.status === "supported")
                }
                onClick={generate}
              >
                시험 대비 문제 만들기
              </button>
            </div>
            {dirty && <p>변경한 내용을 저장하면 문제를 만들 수 있어요.</p>}
          </div>
        )}
      </Modal>
    </div>
  );
}

function SettingValue({
  label,
  value,
  compact,
}: {
  label: string;
  value?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={styles.settingValue} data-compact={compact || undefined}>
      <dt>{label}</dt>
      <dd data-filled={Boolean(value) || undefined}>
        {value ? (
          <div key={typeof value === "string" ? value : label} className={styles.settingContent}>
            {value}
          </div>
        ) : (
          <span className="sr-only">값 없음</span>
        )}
      </dd>
    </div>
  );
}

function hasExamConditions(profile: CourseExamProfileT, namedExam: boolean) {
  return Boolean(
    profile.professorInstructions.trim() ||
      profile.scopeMaterialIds?.length ||
      (profile.noticeHighlights && Object.values(profile.noticeHighlights).some(Boolean)) ||
      profile.examRequest.trim() ||
      profile.examComposition ||
      profile.items.length ||
      profile.timeMinutes !== null ||
      profile.totalPoints !== null ||
      (!namedExam && (profile.defaultRequest.trim() || profile.questionComposition)),
  );
}

function ExamRequestPreview({ requests }: { requests: string[] }) {
  const text = [...new Set(requests.map((request) => request.trim()).filter(Boolean))].join("\n");
  const preview = Array.from(text.replace(/\s+/g, " "));
  if (preview.length <= 160 && text.split("\n").length <= 3) return <p>{text}</p>;

  return (
    <details className={styles.requestDetails}>
      <summary>
        시험 범위·요청 전체 보기
        <span className={styles.requestPreview} aria-hidden="true">
          {preview.slice(0, 160).join("")}…
        </span>
      </summary>
      <p>{text}</p>
    </details>
  );
}

function ExamCountdown({ nextExam }: { nextExam: NextExam | null }) {
  if (!nextExam) {
    return (
      <p className={styles.countdown} data-empty>
        <CalendarDays size={16} aria-hidden />
        <span>시험 날짜를 일정에 넣으면 남은 날짜에 맞춰 준비할 수 있어요</span>
        <Link href="/dashboard/calendar">일정 추가</Link>
      </p>
    );
  }
  const urgent = nextExam.dday <= 3;
  return (
    <p className={styles.countdown} data-urgent={urgent || undefined}>
      <strong className={styles.dday}>{nextExam.dday === 0 ? "오늘" : `D-${nextExam.dday}`}</strong>
      <span>
        {nextExam.title} · {nextExam.when}
      </span>
    </p>
  );
}

function ExamProgress({
  noticeDone,
  scopeDone,
  practiceHref,
}: {
  noticeDone: boolean;
  scopeDone: boolean;
  practiceHref: string | null;
}) {
  const steps = [
    { label: "공지 정리", hint: "범위·형식·배점", done: noticeDone },
    { label: "범위 자료 연결", hint: "시험에 나올 자료", done: scopeDone },
    { label: "연습 문제", hint: "공지 기준으로 출제", done: false },
  ];
  const current = steps.findIndex((step) => !step.done);
  return (
    <ol className={styles.progress} aria-label="시험 준비 단계">
      {steps.map((step, index) => {
        const state = step.done ? "done" : index === current ? "current" : "todo";
        const body = (
          <>
            <span className={styles.progressLabel}>
              <span className={styles.progressNumber}>
                {step.done ? <Check size={12} strokeWidth={3} aria-hidden /> : index + 1}
              </span>
              {step.label}
            </span>
            <span className={styles.progressHint}>
              {state === "done" ? "완료" : state === "current" ? "지금 할 일" : step.hint}
            </span>
          </>
        );
        return (
          <li
            key={step.label}
            data-state={state}
            aria-current={state === "current" ? "step" : undefined}
          >
            {index === 2 && practiceHref ? <Link href={practiceHref}>{body}</Link> : body}
          </li>
        );
      })}
    </ol>
  );
}
