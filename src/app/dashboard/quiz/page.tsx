import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import { AppleEmptyState } from "@/components/apple-empty";
import { AppleShell } from "@/components/apple-shell";
import { ReviewSectionTabs } from "@/components/page-header";
import plain from "@/components/plain.module.css";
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

const ALL = "all";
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
  const currentTerm = inferAcademicTerm();
  const currentKey = academicTermKey(currentTerm.year, currentTerm.term);
  const askedTerm =
    requestedTerm === ALL || requestedTerm === PERSONAL || parseAcademicTermKey(requestedTerm)
      ? requestedTerm
      : undefined;
  /** Quizzes without a term are shown with the current one, so a new quiz never goes missing. */
  const holds = (key: string, courseTerm: string) =>
    key === ALL || key === courseTerm || (key === currentKey && courseTerm === PERSONAL);
  const folderTerm = requestedCourseFolder
    ? termOf(requestedCourseFolder)
    : withoutCourse
      ? PERSONAL
      : null;
  const termKey = folderTerm
    ? askedTerm && holds(askedTerm, folderTerm)
      ? askedTerm
      : folderTerm
    : (askedTerm ?? (examCourse ? ALL : openingTerm()));

  /** This term's quizzes come first. Before it has any, the latest term that does. */
  function openingTerm() {
    const made = courses.filter((course) => course.count > 0);
    if (unassignedCount > 0 || made.some((course) => holds(currentKey, termOf(course))))
      return currentKey;
    const [latest] = made
      .flatMap(({ semesterYear, semesterTerm }) =>
        semesterYear && semesterTerm ? [{ year: semesterYear, term: semesterTerm }] : [],
      )
      .sort(compareAcademicTerms);
    return latest ? academicTermKey(latest.year, latest.term) : currentKey;
  }

  const selectedTerm = parseAcademicTermKey(termKey);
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
  // The chips over the list: every course of the term that has quizzes, and the one in the link.
  const folders = [
    ...courses
      .filter(
        (course) =>
          holds(termKey, termOf(course)) && (course.count > 0 || course.id === selectedCourse),
      )
      .map(({ id, name, count }) => ({ key: id, id: id as string | null, name, count })),
    ...(holds(termKey, PERSONAL) && (unassignedCount > 0 || withoutCourse)
      ? [{ key: UNASSIGNED, id: null, name: "과목 미지정", count: unassignedCount }]
      : []),
  ];
  const shown =
    selectedCourse === undefined
      ? folders
      : folders.filter((folder) => folder.id === selectedCourse);
  const total = shown.reduce((sum, folder) => sum + folder.count, 0);
  const requestedPage = Number(first(params.page));
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Number.isSafeInteger(requestedPage)
    ? Math.min(Math.max(1, requestedPage), lastPage)
    : 1;
  const sourceTerm = (source: QuizSourceMaterial) => {
    if (!requestedTerm || termKey === ALL || source.id === materialId) return true;
    return source.semesterYear && source.semesterTerm
      ? academicTermKey(source.semesterYear, source.semesterTerm) === termKey
      : termKey === PERSONAL;
  };
  const scopeProfile =
    examCourse && requestedCourseFolder && (!examId || z.uuid().safeParse(examId).success)
      ? await getExamProfile(ownerId, examCourse, examId).catch(() => null)
      : null;
  const [quizzes, recentSources, linkedSources] = await Promise.all([
    total
      ? listGeneratedQuizzes({
          ownerId,
          courseIds: shown.map((folder) => folder.id),
          offset: (page - 1) * PAGE_SIZE,
          limit: PAGE_SIZE,
        })
      : [],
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
  const courseKey = requestedCourseFolder?.id ?? (withoutCourse ? UNASSIGNED : undefined);
  const examHref = requestedCourseFolder
    ? `/dashboard/study/${requestedCourseFolder.id}/exam${examId && z.uuid().safeParse(examId).success ? `?examId=${examId}` : ""}`
    : "/dashboard/study";

  return (
    <AppleShell>
      <ReviewSectionTabs current="quiz" />
      <header className="mt-4 flex flex-col gap-4 sm:mt-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="break-words text-[30px] leading-[1.12] wght-700 tracking-[-0.022em] text-fg sm:text-[38px]">
            내 문제
          </h1>
          <p className="mt-2 text-[15px] text-[var(--color-fg-muted)]">
            {termLabel ?? "전체 학기"}, 문제 {total}세트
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
      ) : (
        <section className="mt-5 sm:mt-7" aria-label="문제 목록">
          {(folders.length > 1 || courseKey) && (
            <nav aria-label="과목" className="-mx-5 mb-4 sm:mx-0">
              <ul className="flex gap-2 overflow-x-auto px-5 [scrollbar-width:none] sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">
                {[{ key: undefined, name: "모든 과목" }, ...folders].map(({ key, name }) => (
                  <li key={key ?? ALL} className="shrink-0">
                    <Link
                      href={folderHref(termKey, key)}
                      scroll={false}
                      aria-current={key === courseKey ? "page" : undefined}
                      className={`${plain.chip} whitespace-nowrap`}
                    >
                      {name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          {quizzes.length ? (
            <QuizzesGrid quizzes={quizzes} />
          ) : (
            <AppleEmptyState
              size="sm"
              title={
                courses.some((course) => course.count > 0) || unassignedCount > 0
                  ? "여기에는 아직 문제가 없어요"
                  : "아직 만든 문제가 없어요"
              }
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
      )}
    </AppleShell>
  );
}
