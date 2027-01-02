import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppleEmptyState } from "@/components/apple-empty";
import { AppleShell } from "@/components/apple-shell";
import { OfflineSummarySaver } from "@/components/offline/offline-savers";
import { OperationReport } from "@/components/operation-report";
import { BackLink } from "@/components/page-header";
import plain from "@/components/plain.module.css";
import { type RailStep, StepRail } from "@/components/step-rail";
import { tryGetOwnerId } from "@/lib/auth";
import { getLatestJob } from "@/lib/data/jobs";
import { findLectureByMaterial } from "@/lib/data/lecture-recordings";
import {
  getMaterialDetail,
  listMaterialsByCourse,
  type MaterialDetail,
  type MaterialListItem,
} from "@/lib/data/materials";
import { getExtractedExam, listQuizzesForMaterial } from "@/lib/data/quizzes";
import { LECTURE_MATERIAL_MIME } from "@/lib/lecture-material";
import { getDefaultStyles, type SummaryStyle } from "@/lib/material-policy";
import { createSignedReadUrl } from "@/lib/storage";
import { detectSubject } from "@/lib/subject-detector";
import { sortByTitle } from "../sort-materials";
import { ExtractExamView } from "./extract-exam-view";
import { GenerateButton, type SiblingMaterialOption } from "./generate-button";
import { MaterialTabs } from "./material-tabs";
import { MaterialView } from "./material-view";
import { QuizAsk } from "./quiz-ask";
import { ReplaceFailedMaterial } from "./replace-failed-material";
import { ResummarizePanel } from "./resummarize-panel";
import { SummarizeWithStyles } from "./summarize-with-styles";
import { SummaryPane } from "./summary-column";
import { SummaryLoading } from "./summary-loading";
import { SummaryScrollButtons } from "./summary-scroll-buttons";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function MaterialDetailPage({
  params,
}: {
  params: Promise<{ course: string; material: string }>;
}) {
  const { material: materialParam } = await params;
  const materialId = decodeURIComponent(materialParam);

  if (!UUID_RE.test(materialId)) notFound();

  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const detail = await getMaterialDetail({ ownerId, materialId });
  if (!detail) notFound();
  // A class is read on its own page, with the recording beside the text.
  if (detail.mimeType === LECTURE_MATERIAL_MIME) {
    const lecture = await findLectureByMaterial(ownerId, detail.id);
    if (lecture?.courseId) redirect(`/dashboard/study/${lecture.courseId}/lectures/${lecture.id}`);
    // Its course was deleted. Putting it in another one brings the class page back.
    if (lecture) {
      return (
        <AppleShell>
          <AppleEmptyState
            title="이 수업을 둘 과목을 골라 주세요"
            sub="과목이 지워져서 따로 보관하고 있어요. 과목 미분류 자료의 메뉴에서 과목으로 옮기면 녹음과 정리를 다시 볼 수 있어요."
            ctaPrimary={{
              href: "/dashboard/study/unassigned",
              label: "과목 미분류 자료로",
              tone: "primary",
            }}
          />
        </AppleShell>
      );
    }
  }

  const courseLabel = detail.course?.name ?? "과목 미분류 자료";
  const courseRouteKey = detail.course?.id ?? "unassigned";
  const dotColor = detail.course?.color ?? "var(--color-apple-action)";

  // PDF는 원문과 요약을 함께 보여주고, Office·이미지·텍스트는 추출된 요약을 보여준다.
  const isPdf = detail.mimeType === "application/pdf";
  let pdfUrl: string | null = null;
  if (isPdf && detail.storagePath) {
    try {
      pdfUrl = await createSignedReadUrl({ storagePath: detail.storagePath, ownerId });
    } catch {
      pdfUrl = null;
    }
  }

  // summary가 아직 없을 때 — 잡 상태로 안내 분기
  const summarizeJob = detail.summary
    ? null
    : await getLatestJob({ ownerId, materialId: detail.id, tool: "summarize" });
  const summarizeError = summarizeJob?.errorMessage ?? null;

  // type=exam은 별도 흐름 — 본문에서 기출문제·정답·해설 추출
  // (요약 생성 X. CLAUDE.md §4 치팅 라인)
  const isExamType = detail.type === "exam";
  const extracted = isExamType ? await getExtractedExam({ ownerId, materialId: detail.id }) : null;
  const quizJob = extracted
    ? null
    : await getLatestJob({ ownerId, materialId: detail.id, tool: "quiz" });
  const extractJob =
    isExamType && !extracted
      ? (quizJob ?? (await getLatestJob({ ownerId, materialId: detail.id, tool: "exam-extract" })))
      : null;

  // 요약 스타일 default — 강의명·자료 제목에서 과목 추론 후 type별 추천 (2~3개)
  // exam은 빈 배열 — picker 자체를 안 보임
  const subject = detectSubject({
    courseName: detail.course?.name ?? null,
    materialTitle: detail.title,
  });
  const defaultStyles: SummaryStyle[] = isExamType ? [] : getDefaultStyles(detail.type, subject);

  // 이 자료로 만든 모든 퀴즈 — 요약 다 읽은 뒤 "전에 만든 문제 다시 풀기" 진입점.
  // 종전엔 풀어본 적 있는 퀴즈만 today에 보였고, 만들기만 한 퀴즈는 어디서도 못 찾았음.
  // exam type은 별도 흐름이라 제외.
  const materialQuizzes = isExamType
    ? []
    : await listQuizzesForMaterial({ ownerId, materialId: detail.id, limit: 10 });

  // 같은 과목의 다른 자료들 — 상단 chip rail로 바로 전환 (사용자 요청 2026-05-30).
  // course 없는 개인 공부 자료(orphan)는 nav 안 띄움 (의미 없음).
  const siblingMaterials: MaterialListItem[] = detail.course?.id
    ? sortByTitle(await listMaterialsByCourse({ ownerId, courseId: detail.course.id }))
    : [];

  return (
    <div>
      <div className="mx-auto w-full max-w-[920px] px-5 pb-24 pt-3 sm:px-8 sm:pb-28 sm:pt-8 md:max-w-[1600px] md:px-6 xl:px-8">
        {/* Phones keep the way back and the sibling materials on one line that scrolls sideways. */}
        <div className="flex items-center gap-2 max-md:-mx-5 max-md:overflow-x-auto max-md:px-5 max-md:[scrollbar-width:none] max-md:sm:-mx-8 max-md:sm:px-8 md:block">
          <BackLink
            href={`/dashboard/study/${courseRouteKey}`}
            label={courseLabel}
            className="max-md:max-w-[70vw] max-md:shrink-0"
          />
          <MaterialTabs
            courseLabel={courseLabel}
            materials={siblingMaterials}
            currentMaterialId={detail.id}
          />
        </div>
        <Hero
          detail={detail}
          dotColor={dotColor}
          pdfUrl={!isExamType && detail.summary && isPdf ? pdfUrl : null}
          steps={
            isExamType
              ? null
              : materialSteps(Boolean(detail.summary), materialQuizzes.length, summarizeJob?.status)
          }
        />
        {!isExamType && detail.summary && (
          <OfflineSummarySaver
            ownerId={ownerId}
            materialId={detail.id}
            title={detail.title}
            course={detail.course?.name ?? null}
            version={detail.lastSummarizedAt ?? detail.summary.requestedScope ?? "full"}
          />
        )}
        {!isExamType && detail.summary && (
          <SummaryScrollButtons bottomTargetId="generate" phoneBar={Boolean(isPdf && pdfUrl)} />
        )}

        {!isExamType &&
          detail.summary &&
          materialQuizzes.length === 0 &&
          quizJob?.status !== "pending" &&
          quizJob?.status !== "running" && (
            <QuizAsk
              courseSlug={courseLabel}
              courseId={detail.course?.id}
              materialId={detail.id}
              materialTitle={detail.title}
              materialType={detail.type}
              siblingMaterials={siblingMaterials.map((s) => ({
                id: s.id,
                title: s.title,
                type: s.type,
              }))}
              className="mt-6 fade-up fade-up-2"
            />
          )}

        {isExamType ? (
          extracted ? (
            <ExtractExamView extracted={extracted} className="mt-6 fade-up fade-up-3 sm:mt-8" />
          ) : extractJob?.status === "pending" || extractJob?.status === "running" ? (
            <ExtractExamLoading className="mt-6 fade-up fade-up-3 sm:mt-8" />
          ) : (
            <ExtractExamEmpty
              courseLabel={courseLabel}
              detail={detail}
              failedJob={extractJob?.status === "error" ? extractJob : null}
              className="mt-6 fade-up fade-up-3 sm:mt-8"
              siblingMaterials={siblingMaterials.map((s) => ({
                id: s.id,
                title: s.title,
                type: s.type,
              }))}
            />
          )
        ) : detail.summary ? (
          isPdf && pdfUrl ? (
            <MaterialView
              key={`${detail.id}:${detail.lastSummarizedAt ?? detail.summary.requestedScope ?? "full"}`}
              pdfUrl={pdfUrl}
              summary={detail.summary}
              coreSummary={detail.coreSummary}
              materialId={detail.id}
              materialTitle={detail.title}
              className="mt-4 fade-up fade-up-3 md:mt-8"
            />
          ) : (
            <SummaryPane
              key={`${detail.id}:${detail.lastSummarizedAt ?? detail.summary.requestedScope ?? "full"}`}
              summary={detail.summary}
              coreSummary={detail.coreSummary}
              materialId={detail.id}
              materialTitle={detail.title}
              className="mt-4 fade-up fade-up-3 md:mt-8"
            />
          )
        ) : summarizeJob?.status === "error" ? (
          <SummaryErrorCard
            materialId={detail.id}
            filename={detail.title}
            courseId={detail.course?.id ?? null}
            courseRouteKey={courseRouteKey}
            studyPeriod={detail.studyPeriod ?? null}
            materialType={detail.type}
            summarizeError={summarizeError}
            jobId={summarizeJob.id}
            defaultStyles={defaultStyles}
            className="mt-6 fade-up fade-up-3 sm:mt-8"
          />
        ) : (
          <SummaryLoading
            materialId={detail.id}
            className="mt-6 fade-up fade-up-3 sm:mt-8"
            fallback={<EmptySummary materialId={detail.id} defaultStyles={defaultStyles} />}
          />
        )}

        {!isExamType && detail.summary && (
          <ResummarizePanel materialId={detail.id} className="mt-14 fade-up fade-up-3" />
        )}

        {!isExamType && detail.summaryKeywords && detail.summaryKeywords.length > 0 && (
          <Keywords keywords={detail.summaryKeywords} className="mt-12 fade-up fade-up-2" />
        )}

        {materialQuizzes.length > 0 && (
          <MaterialQuizzes quizzes={materialQuizzes} className="mt-14 fade-up fade-up-3" />
        )}

        {!isExamType && quizJob?.status === "error" && quizJob.errorMessage && (
          <p role="status" className="mt-6 text-sm text-[var(--color-urgent-strong)]">
            {quizJob.errorMessage}
          </p>
        )}

        <CtaCard
          detail={detail}
          courseLabel={courseLabel}
          siblingMaterials={siblingMaterials.map((s) => ({
            id: s.id,
            title: s.title,
            type: s.type,
          }))}
        />
      </div>
    </div>
  );
}

/** 요약 읽기 → 문제 풀기 → 복습 넣기, so the page says where the student is. */
function materialSteps(
  hasSummary: boolean,
  quizCount: number,
  jobStatus: string | undefined,
): RailStep[] {
  const summary: RailStep = hasSummary
    ? { label: "요약 읽기", state: quizCount > 0 ? "done" : "now", tone: "summary" }
    : {
        label: "요약 읽기",
        state: "now",
        tone: "summary",
        // No active job and no summary: the upload left it to the student's own AI.
        sub:
          jobStatus === "error"
            ? "다시 요청"
            : jobStatus === "pending" || jobStatus === "running"
              ? "만드는 중"
              : "아직 없어요",
      };
  return [
    summary,
    {
      label: "문제 풀기",
      tone: "quiz",
      state: quizCount > 0 ? "now" : "todo",
      sub: quizCount > 0 ? `${quizCount}세트` : undefined,
    },
    {
      label: "복습 넣기",
      state: "todo",
      tone: "review",
      sub: quizCount > 0 ? "틀린 문제 자동" : undefined,
    },
  ];
}

function Hero({
  detail,
  dotColor,
  pdfUrl,
  steps,
}: {
  detail: MaterialDetail;
  dotColor: string;
  /** Phones have no PDF pane beside the summary, so the original opens from here. */
  pdfUrl: string | null;
  steps: RailStep[] | null;
}) {
  const meta = [
    detail.pageCount != null ? `${detail.pageCount}쪽` : null,
    `${formatRelative(detail.uploadedAt)} 올림`,
    detail.lastSummarizedAt ? `요약 ${formatRelative(detail.lastSummarizedAt)}` : null,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <header className="mt-3 fade-up fade-up-2 md:mt-5">
      <p
        className="text-[14px] wght-600 md:text-[16px]"
        style={{ color: `color-mix(in srgb, ${dotColor} 45%, var(--color-fg))` }}
      >
        {labelForType(detail.type)}
      </p>
      <h1
        className="mt-0.5 break-keep text-[24px] leading-[30px] tracking-[-0.045em] wght-700 text-fg md:mt-1 md:text-[38px] md:leading-[44px]"
        style={{ overflowWrap: "anywhere" }}
      >
        {detail.title}
      </h1>
      <p className="mt-1 text-[14px] tracking-[-0.02em] text-sub md:mt-2 md:text-[16px]">
        {meta}
        {pdfUrl && (
          <a
            href={pdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="relative ml-2.5 whitespace-nowrap wght-560 text-[var(--color-apple-action)] after:absolute after:-inset-x-2 after:-inset-y-3 md:hidden"
          >
            PDF 원문 열기
          </a>
        )}
      </p>
      {steps && (
        <div className="mt-4 max-w-[560px] md:mt-6">
          <StepRail steps={steps} label="이 자료 공부 단계" />
        </div>
      )}
    </header>
  );
}

function Keywords({ keywords, className }: { keywords: string[]; className?: string }) {
  return (
    <section className={className}>
      <h2 className={plain.title}>핵심 키워드</h2>
      <ul className="mt-3 flex flex-wrap gap-1.5">
        {keywords.slice(0, 16).map((k) => (
          <li key={k}>
            <span className="inline-block rounded-[16px] bg-group px-3.5 py-2 text-[16px] tracking-[-0.02em] wght-500 text-fg">
              {k}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ─────────── type=exam 분기 컴포넌트들 ─────────── */

function ExtractExamEmpty({
  courseLabel,
  detail,
  failedJob,
  className,
  siblingMaterials,
}: {
  courseLabel: string;
  detail: MaterialDetail;
  failedJob: { id: string; errorMessage: string | null } | null;
  className?: string;
  siblingMaterials: SiblingMaterialOption[];
}) {
  const isErrorState = failedJob !== null;
  return (
    <section className={className}>
      <div className="">
        <p className="text-[18px] wght-620 text-[var(--color-apple-ink)]">
          {isErrorState ? "기출 추출에 실패했어요" : "기출문제를 추출해 볼까요?"}
        </p>
        <p className="mt-2 max-w-[460px] text-[16px] leading-[1.6] wght-450 text-[var(--color-apple-muted)]">
          {failedJob
            ? (failedJob.errorMessage ??
              "잠시 후 다시 시도하면 보통 풀려요. 자료가 시험지가 아니라면 자료 종류를 다시 설정해 주세요.")
            : "이 자료의 문제, 정답, 해설을 그대로 가져와요. 새 문제를 만들지 않아요. 본인이 풀어보고 답을 적은 뒤 정답을 확인할 수 있어요."}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <GenerateButton
            variant="primary"
            courseSlug={courseLabel}
            courseId={detail.course?.id}
            materialId={detail.id}
            materialTitle={detail.title}
            materialType={detail.type}
            siblingMaterials={siblingMaterials.map((s) => ({
              id: s.id,
              title: s.title,
              type: s.type,
            }))}
          />
          {failedJob && (
            <OperationReport key={failedJob.id} context={{ source: "job", jobId: failedJob.id }} />
          )}
        </div>
      </div>
    </section>
  );
}

function ExtractExamLoading({ className }: { className?: string }) {
  return (
    <section className={className}>
      <div className="">
        <p className="text-[16px] wght-560 text-[var(--color-apple-ink)]">
          기출문제를 추출하는 중이에요
        </p>
        <p className="mt-2 max-w-[460px] text-[16px] leading-[1.6] wght-450 text-[var(--color-apple-muted)]">
          본문에서 문제, 정답, 해설을 그대로 가져오고 있어요. 30~60초 정도 걸려요.
        </p>
      </div>
    </section>
  );
}

function EmptySummary({
  materialId,
  defaultStyles,
  className,
}: {
  materialId: string;
  defaultStyles: SummaryStyle[];
  className?: string;
}) {
  return (
    <section className={className}>
      <div className="">
        <p className="text-[18px] wght-620 text-[var(--color-apple-ink)]">아직 요약이 없어요</p>
        <p className="mt-2 max-w-[420px] text-[16px] leading-[1.6] wght-450 text-[var(--color-apple-muted)]">
          자료 본문에서 핵심 단원, 키워드, 복습 포인트를 정리해요. 30~60초 걸려요.
        </p>
        <div className="mt-6">
          <SummarizeWithStyles materialId={materialId} defaultStyles={defaultStyles} />
        </div>
      </div>
    </section>
  );
}

/**
 * summary 잡이 error로 끝났을 때 — 사용자에게 이유를 보여주고 다시 시도하게.
 * "그냥 다시 만들기"만 띄우면 무한 retry될 수 있으니 "다른 자료 올리러 가기" fallback도 함께.
 */
function SummaryErrorCard({
  materialId,
  filename,
  courseId,
  courseRouteKey,
  studyPeriod,
  materialType,
  summarizeError,
  jobId,
  defaultStyles,
  className,
}: {
  materialId: string;
  filename: string;
  courseId: string | null;
  courseRouteKey: string;
  studyPeriod: NonNullable<MaterialDetail["studyPeriod"]> | null;
  materialType: MaterialDetail["type"];
  summarizeError: string | null;
  jobId: string;
  defaultStyles: SummaryStyle[];
  className?: string;
}) {
  const body =
    summarizeError || "잠시 후 다시 시도하면 보통 풀려요. 같은 자료를 다시 올리는 것도 방법이에요.";
  return (
    <section className={className}>
      <div className="">
        <div className="flex items-center gap-2">
          <p className="text-[18px] wght-620 text-[var(--color-apple-ink)]">
            요약을 만들지 못했어요
          </p>
        </div>
        <p className="mt-4 max-w-[560px] text-[16px] leading-[1.6] wght-450 text-[var(--color-apple-muted)]">
          {body}
        </p>
        <div className="mt-7 flex flex-wrap items-start gap-4">
          <SummarizeWithStyles materialId={materialId} defaultStyles={defaultStyles} />
          <Link href="/dashboard/study" className={plain.button}>
            다른 자료 올리러 가기
          </Link>
          <OperationReport key={jobId} context={{ source: "job", jobId }} />
        </div>
        <ReplaceFailedMaterial
          materialId={materialId}
          courseId={courseId}
          courseRouteKey={courseRouteKey}
          studyPeriod={studyPeriod}
          title={filename}
          materialType={materialType}
        />
        <p className="mt-4 text-[16px] wght-450 text-[var(--color-apple-muted)]">{filename}</p>
      </div>
    </section>
  );
}

/**
 * 이 자료로 만든 퀴즈 목록 — 요약 바로 아래·CTA 위에 박힘.
 *
 * 사용자가 자료를 다시 열었을 때 "전에 만든 다른 난이도 문제 다시 풀기"로 직진할 수 있게
 * 항상 자료 시야 안에 둔다. 사이드바 "내 문제"가 글로벌이라면 여기는 자료별 로컬 인덱스.
 *
 * 정책:
 *   - quizzes 0개면 호출부에서 컴포넌트 자체를 안 띄움 (조용히 숨김)
 *   - 풀어본 적 있는 세트는 최근 점수, 안 풀어본 세트는 "아직 안 풀었어요" 액센트
 *   - 카드 클릭 시 풀이 화면으로 직진 (자료 슬러그 모름·이미 자료 안이라 quizId만)
 */
function MaterialQuizzes({
  quizzes,
  className,
}: {
  quizzes: Array<{
    id: string;
    title: string;
    difficulty: "쉬움" | "보통" | "어려움";
    questionCount: number;
    createdAt: string;
    attemptCount: number;
    lastScore: number | null;
    lastAttemptTotal: number | null;
    wrongCount: number;
  }>;
  className?: string;
}) {
  return (
    <section className={className}>
      <header className="flex items-center justify-between gap-3">
        <h2 className={plain.title}>이 자료로 만든 문제</h2>
        <Link href="/dashboard/quiz" className={plain.button}>
          내 문제 전체
        </Link>
      </header>
      <ul className={plain.rows}>
        {quizzes.map((q) => {
          // 이미 풀었고 마지막 시도에 못 맞힌 문제가 있으면 카드 클릭 = 오답 복습.
          // wrongCount는 wrong_items_v 뷰 기준 실제 남은 오답 수 — 빼셈을 쓰지 않는다.
          const hasWrong = q.attemptCount > 0 && q.wrongCount > 0;
          const href = hasWrong ? `/dashboard/quiz/${q.id}/wrong` : `/dashboard/quiz/${q.id}`;
          return (
            <li key={q.id}>
              <Link href={href} className={plain.row}>
                <span className="min-w-0">
                  <span className={plain.name}>{q.title}</span>
                  <span className={plain.sub}>
                    {q.difficulty}, {q.questionCount}문제, {formatRelative(q.createdAt)}
                  </span>
                </span>
                <span className={`${plain.value} text-right`} data-full={hasWrong || undefined}>
                  {hasWrong
                    ? `오답 ${q.wrongCount}개`
                    : q.attemptCount === 0
                      ? "새 문제"
                      : q.lastScore !== null && q.lastAttemptTotal !== null
                        ? `${q.lastScore}/${q.lastAttemptTotal}`
                        : `${q.attemptCount}번 풀이`}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function CtaCard({
  detail,
  courseLabel,
  siblingMaterials,
}: {
  detail: MaterialDetail;
  courseLabel: string;
  siblingMaterials: SiblingMaterialOption[];
}) {
  // type=exam은 별도 흐름 — 위쪽에 추출 결과·게이트가 이미 있으니 CTA 카드 X (정보 중복).
  if (detail.type === "exam") return null;

  return (
    // 결과 화면 "새 문제 만들기"가 #generate 해시로 직진하면 여기로 스크롤된다.
    // scroll-mt-* 는 sticky 헤더 가림 보정 — 윗 헤더 약 56px + 여백 여유로 80px.
    <section
      id="generate"
      aria-labelledby="generate-heading"
      tabIndex={-1}
      className="mt-14 fade-up fade-up-4 scroll-mt-[80px]"
    >
      <div>
        <h2 id="generate-heading" className={plain.title}>
          {detail.summary ? "연습문제를 만들까요?" : "직접 풀어보면서 점검"}
        </h2>
        <p className={plain.lead}>
          객관식, 단답형, 서술형까지 이 자료 기준으로 바로 점검할 수 있어요. 모든 문제는 이 자료의
          문장에서만 나와요.
        </p>

        <div className="mt-5">
          <GenerateButton
            key={detail.id}
            variant="primary"
            courseSlug={courseLabel}
            courseId={detail.course?.id}
            materialId={detail.id}
            materialTitle={detail.title}
            materialType={detail.type}
            showCountChoices={Boolean(detail.summary)}
            siblingMaterials={siblingMaterials.map((s) => ({
              id: s.id,
              title: s.title,
              type: s.type,
            }))}
          />
        </div>
      </div>
    </section>
  );
}

/* ─────────── 헬퍼 ─────────── */

function labelForType(type: MaterialDetail["type"]): string {
  switch (type) {
    case "lecture":
      return "강의자료";
    case "assignment":
      return "과제";
    case "exam":
      return "시험";
    case "syllabus":
      return "강의계획서";
    case "team":
      return "팀플";
    case "notice":
      return "공지";
    default:
      return "자료";
  }
}

function formatRelative(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "최근";
  const diff = Date.now() - then;
  const min = Math.round(diff / 60000);
  if (min < 1) return "방금 전";
  if (min < 60) return `${min}분 전`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}시간 전`;
  const day = Math.round(hr / 24);
  if (day < 30) return `${day}일 전`;
  const mon = Math.round(day / 30);
  return `${mon}개월 전`;
}
