import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AppleEmptyState } from "@/components/apple-empty";
import { AppleShell } from "@/components/apple-shell";
import ui from "@/components/group.module.css";
import { LearningFolderRow } from "@/components/learning-folder-row";
import { ReviewSectionTabs } from "@/components/page-header";
import {
  academicTermKey,
  academicTermLabel,
  compareAcademicTerms,
  inferAcademicTerm,
  parseAcademicTermKey,
  type SemesterTerm,
} from "@/lib/academic";
import { tryGetOwnerId } from "@/lib/auth";
import { getExamProfile } from "@/lib/data/course-exams";
import { listQuizSourceMaterials, type QuizSourceMaterial } from "@/lib/data/materials";
import { listGeneratedQuizzes, listQuizFolders } from "@/lib/data/quizzes";
import { NewQuizLauncher } from "./new-quiz-launcher";
import { QuizTermSwitcher } from "./quiz-term-switcher";
import { QuizzesGrid } from "./quizzes-grid";

export const dynamic = "force-dynamic";

const PERSONAL = "personal";
const UNASSIGNED = "unassigned";
const PAGE_SIZE = 24;

function folderHref(term: string, course?: string, page?: number) {
  const query = new URLSearchParams({ term });
  if (course) query.set("course", course);
  if (page && page > 1) query.set("page", String(page));
  return `/dashboard/quiz?${query}`;
}

function first(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function QuizIndexPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) redirect("/login");

  const params = await searchParams;
  const materialId = z.uuid().safeParse(first(params.material)).data;
  const requestedTerm = first(params.term);
  const requestedCourse = first(params.course);
  const examCourse = first(params.examCourse);
  const examId = first(params.examId);
  const { courses, unassignedCount, unavailable } = await listQuizFolders(ownerId);
  const termOf = (course: (typeof courses)[number]) =>
    course.semesterYear && course.semesterTerm
      ? academicTermKey(course.semesterYear, course.semesterTerm)
      : PERSONAL;
  const requestedCourseFolder = courses.find(
    (course) => course.id === (examCourse ?? requestedCourse),
  );
  const withoutCourse = !examCourse && requestedCourse === UNASSIGNED;
  const selectedCourse = withoutCourse ? null : requestedCourseFolder?.id;
  const termKey = requestedCourseFolder
    ? termOf(requestedCourseFolder)
    : withoutCourse || requestedTerm === PERSONAL
      ? PERSONAL
      : parseAcademicTermKey(requestedTerm)
        ? (requestedTerm ?? "all")
        : "all";
  const selectedTerm = parseAcademicTermKey(termKey);
  const currentTerm = inferAcademicTerm();
  const terms = new Map<string, { year: number; term: SemesterTerm }>([
    [academicTermKey(currentTerm.year, currentTerm.term), currentTerm],
  ]);
  if (selectedTerm) terms.set(termKey, selectedTerm);
  for (const course of courses) {
    if (course.semesterYear && course.semesterTerm)
      terms.set(termOf(course), { year: course.semesterYear, term: course.semesterTerm });
  }
  const academicTerms = [...terms.values()].sort(compareAcademicTerms);
  const termLabel = selectedTerm
    ? academicTermLabel(selectedTerm.year, selectedTerm.term)
    : termKey === PERSONAL
      ? "학기 미지정"
      : null;
  const visibleCourses = courses.filter((course) => termOf(course) === termKey);
  const total = withoutCourse ? unassignedCount : (requestedCourseFolder?.count ?? 0);
  const requestedPage = Number(first(params.page));
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Number.isSafeInteger(requestedPage)
    ? Math.min(Math.max(1, requestedPage), lastPage)
    : 1;
  const sourceTerm = (source: QuizSourceMaterial) => {
    if (termKey === "all" || source.id === materialId) return true;
    return source.semesterYear && source.semesterTerm
      ? academicTermKey(source.semesterYear, source.semesterTerm) === termKey
      : termKey === PERSONAL;
  };
  const scopeProfile =
    examCourse && requestedCourseFolder && (!examId || z.uuid().safeParse(examId).success)
      ? await getExamProfile(ownerId, examCourse, examId).catch(() => null)
      : null;
  const [quizzes, recentSources, linkedSources] = await Promise.all([
    selectedCourse === undefined
      ? []
      : listGeneratedQuizzes({
          ownerId,
          courseId: selectedCourse,
          offset: (page - 1) * PAGE_SIZE,
          limit: PAGE_SIZE,
        }),
    examCourse
      ? scopeProfile
        ? listQuizSourceMaterials({
            ownerId,
            courseId: examCourse,
            ids: scopeProfile.scopeMaterialIds,
          })
        : []
      : listQuizSourceMaterials({ ownerId, courseId: selectedCourse }),
    !examCourse && materialId && selectedCourse === undefined
      ? listQuizSourceMaterials({ ownerId, ids: [materialId] })
      : [],
  ]);
  const sources = examCourse
    ? (scopeProfile?.scopeMaterialIds ?? []).flatMap((id) =>
        recentSources.filter((source) => source.id === id),
      )
    : [
        ...linkedSources,
        ...recentSources.filter(
          (source) => !linkedSources.some((linked) => linked.id === source.id),
        ),
      ].filter(sourceTerm);
  const validScope = Boolean(
    scopeProfile &&
      sources.length &&
      sources.length === scopeProfile.scopeMaterialIds.length &&
      sources.every((source) => source.canGenerate && source.type !== "exam"),
  );
  const courseName = requestedCourseFolder?.name ?? (withoutCourse ? "과목 미지정" : null);
  const courseKey = requestedCourseFolder?.id ?? (withoutCourse ? UNASSIGNED : undefined);
  const examHref = requestedCourseFolder
    ? `/dashboard/study/${requestedCourseFolder.id}/exam${examId && z.uuid().safeParse(examId).success ? `?examId=${examId}` : ""}`
    : "/dashboard/study";

  return (
    <AppleShell>
      <ReviewSectionTabs current="quiz" />
      {termLabel && (
        <nav
          className="flex flex-wrap items-center gap-2 text-[15px] text-[var(--color-fg-muted)]"
          aria-label="문제 폴더 경로"
        >
          {termLabel ? (
            <Link
              className="inline-flex min-h-11 items-center gap-1.5 hover:underline"
              href="/dashboard/quiz"
            >
              <ChevronLeft size={16} aria-hidden /> 전체 학기
            </Link>
          ) : null}
          {termLabel && <ChevronRight aria-hidden size={13} />}
          {termLabel && courseName ? (
            <Link
              className="inline-flex min-h-11 items-center hover:underline"
              href={folderHref(termKey)}
            >
              {termLabel}
            </Link>
          ) : (
            termLabel && <span aria-current="page">{termLabel}</span>
          )}
          {courseName && <ChevronRight aria-hidden size={13} />}
          {courseName && <span aria-current="page">{courseName}</span>}
        </nav>
      )}

      <header className="mt-4 flex flex-col gap-4 sm:mt-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="break-words text-[30px] leading-[1.12] wght-700 tracking-[-0.022em] text-fg sm:text-[38px]">
            {courseName ?? "내 문제"}
          </h1>
          <p className="mt-2 text-[15px] text-[var(--color-fg-muted)]">
            {courseName
              ? `문제 ${total}세트`
              : termLabel
                ? `${termLabel} 과목을 골라 주세요`
                : "학기를 골라 주세요"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <QuizTermSwitcher
            terms={academicTerms}
            selectedKey={termKey}
            hasPersonal={
              courses.some((course) => termOf(course) === PERSONAL) || unassignedCount > 0
            }
          />
          {(!examCourse || validScope) && (
            <NewQuizLauncher
              key={`${materialId ?? ""}:${courseKey ?? ""}:${examId ?? ""}:${scopeProfile?.revision ?? ""}`}
              sources={sources}
              initialMaterialId={examCourse ? sources[0]?.id : materialId}
              examScopeRevision={examCourse && validScope ? scopeProfile?.revision : undefined}
              examScopeLabel={scopeProfile?.noticeHighlights?.scope}
            />
          )}
        </div>
      </header>

      {examCourse && (
        <p className="mt-5 rounded-[20px] bg-group p-3 text-[15px] text-[var(--color-fg-muted)]">
          {validScope
            ? "시험 준비에서 저장한 자료로 문제를 만들어요."
            : "저장된 연결 자료를 확인해 주세요."}{" "}
          <Link className="text-[var(--color-accent)] underline" href={examHref}>
            시험 준비로 돌아가기
          </Link>
        </p>
      )}

      {unavailable ? (
        <p role="alert" className="mt-6 text-sm text-[var(--color-fg-muted)]">
          문제 폴더를 불러오지 못했어요. 잠시 후 새로고침해 주세요.
        </p>
      ) : courseKey ? (
        <section className="mt-6 sm:mt-8" aria-label="과목 문제 목록">
          {quizzes.length ? (
            <QuizzesGrid quizzes={quizzes} />
          ) : (
            <AppleEmptyState
              size="sm"
              title="이 폴더에 문제 세트가 없어요"
              sub="새 문제를 만들면 여기에 모여요."
              ctaPrimary={{
                href: requestedCourseFolder
                  ? `/dashboard/study/${requestedCourseFolder.id}`
                  : "/dashboard/study",
                label: "학습 자료 보기",
                tone: "primary",
              }}
            />
          )}
          {lastPage > 1 && (
            <nav
              aria-label="문제 목록 페이지"
              className="mt-6 flex flex-wrap items-center justify-center gap-5 text-sm text-[var(--color-fg-muted)]"
            >
              {page > 1 && (
                <Link
                  className="inline-flex min-h-11 items-center text-[var(--color-accent)]"
                  href={folderHref(termKey, courseKey, page - 1)}
                >
                  이전
                </Link>
              )}
              <span>
                {page} / {lastPage}
              </span>
              {page < lastPage && (
                <Link
                  className="inline-flex min-h-11 items-center text-[var(--color-accent)]"
                  href={folderHref(termKey, courseKey, page + 1)}
                >
                  다음
                </Link>
              )}
            </nav>
          )}
        </section>
      ) : (
        <div className="mt-7">
          <ul aria-label={termLabel ? "과목 폴더" : "학기 폴더"} className={ui.group}>
            {termLabel ? (
              <>
                {visibleCourses.map((course) => (
                  <LearningFolderRow
                    key={course.id}
                    href={folderHref(termKey, course.id)}
                    name={course.name}
                    detail={`문제 ${course.count}세트`}
                  />
                ))}
                {termKey === PERSONAL && unassignedCount > 0 && (
                  <LearningFolderRow
                    href={folderHref(termKey, UNASSIGNED)}
                    name="과목 미지정"
                    detail={`문제 ${unassignedCount}세트`}
                  />
                )}
                {!visibleCourses.length && !(termKey === PERSONAL && unassignedCount > 0) && (
                  <li className="col-span-full">
                    <AppleEmptyState
                      size="sm"
                      title="이 학기에는 과목이 없어요"
                      ctaPrimary={{
                        href: "/dashboard/study",
                        label: "공부로 가기",
                        tone: "primary",
                      }}
                    />
                  </li>
                )}
              </>
            ) : (
              <>
                {academicTerms.map(({ year, term }) => {
                  const key = academicTermKey(year, term);
                  const semesterCourses = courses.filter((course) => termOf(course) === key);
                  return (
                    <LearningFolderRow
                      key={key}
                      href={folderHref(key)}
                      term
                      name={academicTermLabel(year, term)}
                      detail={`과목 ${semesterCourses.length}개, 문제 ${semesterCourses.reduce((sum, course) => sum + course.count, 0)}세트`}
                    />
                  );
                })}
                {(courses.some((course) => termOf(course) === PERSONAL) || unassignedCount > 0) && (
                  <LearningFolderRow
                    href={folderHref(PERSONAL)}
                    term
                    name="학기 미지정"
                    detail="개인 공부와 학기가 없는 과목"
                  />
                )}
              </>
            )}
          </ul>
        </div>
      )}
    </AppleShell>
  );
}
