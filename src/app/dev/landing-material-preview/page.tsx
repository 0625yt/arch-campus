import { Search, UserRound } from "lucide-react";
import { notFound } from "next/navigation";
import { BrandMark } from "@/components/brand-mark";
import nav from "@/components/navigation.module.css";
import { QuizSolver } from "../../dashboard/quiz/[quizId]/quiz-solver";
import { ExtractExamView } from "../../dashboard/study/[course]/[material]/extract-exam-view";
import { MaterialView } from "../../dashboard/study/[course]/[material]/material-view";
import { SummaryScrollButtons } from "../../dashboard/study/[course]/[material]/summary-scroll-buttons";
import { PreviewThemeLock } from "./preview-theme-lock";

export const dynamic = "force-dynamic";

import {
  COURSE_COLOR,
  demoCoreSummary,
  demoExam,
  demoQuiz,
  demoSummary,
  MATERIAL_ID,
  quizSets,
} from "../material-fixtures";

export default async function LandingMaterialPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ capture?: string }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  const { capture } = await searchParams;

  if (capture === "practice") {
    return <PracticeCapturePage />;
  }
  if (capture === "quiz") {
    return <QuizCapturePage />;
  }
  if (capture === "exam") {
    return <ExamCapturePage />;
  }

  return (
    <div className="min-h-screen bg-white text-[var(--color-apple-ink)]">
      <PreviewThemeLock />
      <PreviewTopbar />

      <main className="dashboard-canvas min-h-[calc(100vh-48px)]">
        <div
          id="landing-material-preview"
          className="mx-auto w-full max-w-[1400px] px-8 pb-16 pt-8 lg:px-10"
        >
          <section
            data-testid="landing-material-split-capture"
            aria-label="PDF와 요약 분할 보기 예시"
          >
            <nav
              aria-label="현재 위치"
              className="flex items-center gap-1.5 text-[12px] wght-450 text-[var(--color-apple-muted)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              <span>공부</span>
              <span aria-hidden className="text-[var(--color-apple-hairline)]">
                ›
              </span>
              <span className="wght-560" style={{ color: COURSE_COLOR }}>
                인지심리학
              </span>
            </nav>

            <div className="mt-5 flex items-end justify-between gap-8">
              <header>
                <p className="text-[11px] wght-700 uppercase tracking-[0.06em] text-[var(--color-apple-muted)]">
                  강의자료
                </p>
                <h1
                  className="mt-2 text-[36px] leading-[1.05] wght-700 text-[var(--color-apple-ink)]"
                  style={{ letterSpacing: "-0.022em" }}
                >
                  기억과 학습 전략.pdf
                </h1>
                <div
                  className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] wght-450 text-[var(--color-apple-muted)]"
                  style={{ letterSpacing: "-0.012em" }}
                >
                  <span className="tabular-nums">10쪽</span>
                  <span className="text-[var(--color-apple-hairline)]">·</span>
                  <span>오늘 업로드</span>
                  <span className="text-[var(--color-apple-hairline)]">·</span>
                  <span>방금 요약</span>
                  <a
                    href="/landing/demo-material.pdf"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--color-apple-action)] md:hidden"
                  >
                    PDF 원문 열기
                  </a>
                </div>
              </header>

              <span className="mb-1 inline-flex items-center rounded-full border border-[var(--color-apple-hairline-soft)] bg-white/80 px-3 py-1.5 text-[11px] wght-560 text-[var(--color-apple-muted)] shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                실제 제품 UI · 예시 데이터
              </span>
            </div>

            <SummaryScrollButtons bottomTargetId="preview-practice" />
            <MaterialView
              pdfUrl="/landing/demo-material.pdf"
              summary={demoSummary}
              coreSummary={demoCoreSummary}
              materialId={MATERIAL_ID}
              materialTitle="기억과 학습 전략.pdf"
              className="mt-6"
            />
          </section>

          <Keywords keywords={demoSummary.keywords} />
          <section
            id="preview-practice"
            data-testid="landing-material-practice-capture"
            aria-label="자료에서 만든 문제와 추가 생성 예시"
            tabIndex={-1}
            className="mt-8"
          >
            <div className="flex justify-end">
              <span
                className="text-[10.5px] wght-560 text-[var(--color-apple-muted)]"
                style={{ letterSpacing: "-0.012em" }}
              >
                실제 제품 UI · 예시 데이터
              </span>
            </div>
            <QuizSetList />
            <GenerateMoreCard />
          </section>
        </div>
      </main>
    </div>
  );
}

function ExamCapturePage() {
  return (
    <div className="min-h-screen bg-white text-[var(--color-apple-ink)]">
      <PreviewThemeLock />
      <PreviewTopbar />

      <main className="dashboard-canvas min-h-[calc(100vh-48px)]">
        <div className="mx-auto w-full max-w-[1080px] px-8 pb-16 pt-8 lg:px-10">
          <section data-testid="landing-material-exam-capture" aria-label="기출문제 정리 예시">
            <nav
              aria-label="현재 위치"
              className="flex items-center gap-1.5 text-[12px] wght-450 text-[var(--color-apple-muted)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              <span>공부</span>
              <span aria-hidden className="text-[var(--color-apple-hairline)]">
                ›
              </span>
              <span style={{ color: COURSE_COLOR }}>인지심리학</span>
              <span aria-hidden className="text-[var(--color-apple-hairline)]">
                ›
              </span>
              <span className="wght-560 text-[var(--color-apple-ink)]">기출문제</span>
            </nav>

            <div className="mt-5 flex items-end justify-between gap-8">
              <header>
                <p className="text-[11px] wght-700 uppercase tracking-[0.06em] text-[var(--color-apple-muted)]">
                  기출문제
                </p>
                <h1
                  className="mt-2 text-[32px] leading-[1.06] wght-700 text-[var(--color-apple-ink)] sm:text-[36px]"
                  style={{ letterSpacing: "-0.022em" }}
                >
                  2025학년도 인지심리학 중간고사.pdf
                </h1>
                <div
                  className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] wght-450 text-[var(--color-apple-muted)]"
                  style={{ letterSpacing: "-0.012em" }}
                >
                  <span className="tabular-nums">8쪽</span>
                  <span className="text-[var(--color-apple-hairline)]">·</span>
                  <span>오늘 업로드</span>
                  <span className="text-[var(--color-apple-hairline)]">·</span>
                  <span>문제·정답·해설 3개 정리</span>
                </div>
              </header>

              <span className="mb-1 shrink-0 rounded-full border border-[var(--color-apple-hairline-soft)] bg-white/80 px-3 py-1.5 text-[11px] wght-560 text-[var(--color-apple-muted)] shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                실제 제품 UI · 예시 데이터
              </span>
            </div>

            <ExtractExamView recordProgress={false} extracted={demoExam} className="mt-7" />
          </section>
        </div>
      </main>
    </div>
  );
}

function QuizCapturePage() {
  return (
    <div className="min-h-screen bg-white text-[var(--color-apple-ink)]">
      <PreviewThemeLock />
      <PreviewTopbar activeItem="복습" />

      <main className="dashboard-canvas min-h-[calc(100vh-48px)]">
        <div className="mx-auto w-full max-w-[1080px] px-8 pb-14 pt-8 lg:px-10">
          <div className="mb-5 flex justify-end">
            <span className="text-[10.5px] wght-560 text-[var(--color-apple-muted)]">
              실제 제품 UI · 예시 데이터
            </span>
          </div>
          <QuizSolver quiz={demoQuiz} />
        </div>
      </main>
    </div>
  );
}

function PracticeCapturePage() {
  return (
    <div className="min-h-screen bg-white text-[var(--color-apple-ink)]">
      <PreviewThemeLock />
      <PreviewTopbar />

      <main className="dashboard-canvas min-h-[calc(100vh-48px)]">
        <div className="mx-auto w-full max-w-[1400px] px-8 pb-12 pt-8 lg:px-10">
          <nav
            aria-label="현재 위치"
            className="flex items-center gap-1.5 text-[12px] wght-450 text-[var(--color-apple-muted)]"
            style={{ letterSpacing: "-0.012em" }}
          >
            <span>공부</span>
            <span aria-hidden className="text-[var(--color-apple-hairline)]">
              ›
            </span>
            <span style={{ color: COURSE_COLOR }}>인지심리학</span>
            <span aria-hidden className="text-[var(--color-apple-hairline)]">
              ›
            </span>
            <span className="wght-560 text-[var(--color-apple-ink)]">기억과 학습 전략.pdf</span>
          </nav>

          <section
            data-testid="landing-material-practice-capture"
            aria-label="자료에서 만든 문제와 추가 생성 예시"
            className="mt-7"
          >
            <div className="flex items-end justify-between gap-6">
              <div>
                <p className="text-[11px] wght-700 uppercase tracking-[0.06em] text-[var(--color-apple-muted)]">
                  강의자료 복습
                </p>
                <h1
                  className="mt-2 text-[30px] leading-[1.08] wght-700 text-[var(--color-apple-ink)]"
                  style={{ letterSpacing: "-0.022em" }}
                >
                  기억과 학습 전략.pdf
                </h1>
              </div>
              <span className="text-[10.5px] wght-560 text-[var(--color-apple-muted)]">
                실제 제품 UI · 예시 데이터
              </span>
            </div>
            <QuizSetList />
            <GenerateMoreCard />
          </section>
        </div>
      </main>
    </div>
  );
}

/** Static copy of the real GlobalTopbar (same CSS module) for landing captures. */
function PreviewTopbar({ activeItem = "공부" }: { activeItem?: string }) {
  const navItems = ["홈", "공부", "복습", "일정", "도구"];

  return (
    <header className={`${nav.topbar} sticky top-0 z-40`}>
      <div className={nav.desktopInner}>
        <span className={nav.brand}>
          <span aria-hidden className={nav.brandMark}>
            <BrandMark size={26} monochrome />
          </span>
          <span className={nav.wordmark}>arch</span>
          <span className={nav.brandSuffix}>campus</span>
        </span>
        <nav aria-label="주 메뉴" className={nav.desktopNav}>
          {navItems.map((item) => (
            <span
              key={item}
              aria-current={item === activeItem ? "page" : undefined}
              className={`${nav.desktopTab} ${item === activeItem ? nav.activeTab : ""}`}
            >
              {item}
            </span>
          ))}
        </nav>
        <div className={nav.actions}>
          <span className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-3 text-[13px] text-fg-muted">
            <Search aria-hidden size={15} /> 검색
          </span>
          <span className="flex size-9 items-center justify-center rounded-full border border-line text-fg-muted">
            <UserRound aria-hidden size={17} />
          </span>
        </div>
      </div>
    </header>
  );
}

function Keywords({ keywords }: { keywords: string[] }) {
  return (
    <section className="mt-6">
      <h2 className="text-[11px] wght-560 uppercase tracking-[0.06em] text-[var(--color-apple-muted)]">
        핵심 키워드
      </h2>
      <ul className="mt-3 flex flex-wrap gap-1.5">
        {keywords.map((keyword) => (
          <li key={keyword}>
            <span
              className="inline-block rounded-full bg-white px-3 py-1.5 text-[12px] wght-450 text-[var(--color-apple-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.025)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              {keyword}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function QuizSetList() {
  return (
    <section className="mt-3">
      <header className="flex items-baseline justify-between gap-3">
        <h2
          className="text-[14px] wght-620 uppercase text-[var(--color-apple-muted)]"
          style={{ letterSpacing: "0.06em" }}
        >
          이 자료로 만든 문제 · 3세트
        </h2>
        <span
          className="text-[12px] wght-450 text-[var(--color-apple-action)]"
          style={{ letterSpacing: "-0.012em" }}
        >
          내 문제 전체 ›
        </span>
      </header>

      <ul className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-3">
        {quizSets.map((quiz) => (
          <li key={quiz.title}>
            <article className="h-full rounded-[14px] border border-[var(--color-apple-hairline)] bg-white px-4 py-3.5">
              <div className="flex items-baseline justify-between gap-3">
                <span
                  className="text-[11px] wght-560 uppercase"
                  style={{ color: COURSE_COLOR, letterSpacing: "0.06em" }}
                >
                  {quiz.difficulty} · {quiz.questionCount}문제
                </span>
                <span className="shrink-0 text-[11px] wght-450 tabular-nums text-[var(--color-apple-muted)]">
                  {quiz.age}
                </span>
              </div>
              <p
                className="mt-2 text-[14px] wght-560 text-[var(--color-apple-ink)]"
                style={{ letterSpacing: "-0.012em" }}
              >
                {quiz.title}
              </p>
              <p
                className={`mt-1 text-[12px] ${
                  quiz.result === "아직 안 풀었어요"
                    ? "wght-560 text-[var(--color-apple-action)]"
                    : "wght-450 text-[var(--color-apple-muted)]"
                }`}
                style={{ letterSpacing: "-0.012em" }}
              >
                {quiz.result}
              </p>
              {quiz.wrongCount > 0 && (
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-[var(--color-apple-hairline)] pt-2">
                  <span className="text-[11.5px] wght-620 text-[var(--color-urgent-strong)]">
                    오답 {quiz.wrongCount}문제 복습 →
                  </span>
                  <span className="text-[10.5px] wght-450 text-[var(--color-apple-muted)]">
                    누르면 오답만
                  </span>
                </div>
              )}
            </article>
          </li>
        ))}
      </ul>
    </section>
  );
}

function GenerateMoreCard() {
  return (
    <section className="mt-8">
      <div
        className="card-glow-ribbon elev-1 relative overflow-hidden rounded-[18px] bg-white px-8 py-8"
        style={{ ["--ribbon-color" as string]: COURSE_COLOR }}
      >
        <div className="flex items-center justify-between gap-8">
          <div>
            <p
              className="text-[12px] wght-560 uppercase"
              style={{ color: COURSE_COLOR, letterSpacing: "0.06em" }}
            >
              요약을 다 읽었다면
            </p>
            <h2
              className="mt-2 text-[28px] leading-[1.12] wght-620 text-[var(--color-apple-ink)]"
              style={{ letterSpacing: "-0.012em" }}
            >
              문제를 더 만들어 점검해 보세요
            </h2>
            <p
              className="mt-3 max-w-[680px] text-[14px] leading-[1.6] wght-450 text-[var(--color-apple-muted)]"
              style={{ letterSpacing: "-0.022em" }}
            >
              객관식, 단답형, 서술형을 고르고 이 자료의 문장에서만 새 문제를 만들 수 있어요.
            </p>
          </div>
          <button
            type="button"
            className="shrink-0 rounded-full bg-accent px-5 py-3 text-[13px] wght-620 text-on-accent"
          >
            문제 더 만들기
          </button>
        </div>
      </div>
    </section>
  );
}
