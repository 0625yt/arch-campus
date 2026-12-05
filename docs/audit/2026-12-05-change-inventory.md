# 파일별 변경 점검 — 2026-12-05

[운영과 변경 요약](2026-12-05-workspace-refresh.md) · [다음 작업](../NEXT-STEPS.md)

## 이번 점검에서 변경한 직접 의존성

| 패키지 | 이전 잠금 버전 | 현재 잠금 버전 |
|---|---|---|
| `@ai-sdk/anthropic` | 3.0.142 | 3.0.146 |
| `@ai-sdk/google` | 3.0.146 | 3.0.152 |
| `@axe-core/playwright` | 4.14.0 | 4.14.1 |
| `@biomejs/biome` | 2.6.8 | 2.6.10 |
| `@playwright/test` | 1.65.1 | 1.65.2 |
| `@supabase/supabase-js` | 2.119.0 | 2.120.0 |
| `@types/node` | 22.20.5 | 22.20.7 |
| `@types/react` | 19.3.0 | 19.3.3 |
| `@upstash/ratelimit` | 2.2.1 | 2.2.4 |
| `@upstash/redis` | 1.41.0 | 1.41.1 |
| `ai` | 6.0.332 | 6.0.343 |
| `docx` | 9.15.4 | 9.16.2 |
| `lru-cache` | 11.5.3 | 11.5.4 |
| `lucide-react` | 1.73.0 | 1.88.0 |
| `mathjs` | 15.2.0 | 15.3.0 |
| `next` | 16.4.6 | 16.5.0 |
| `officeparser` | 8.1.1 | 8.4.1 |
| `tailwind-merge` | 3.7.0 | 3.7.3 |

비교 기준은 이번 점검 직전의 로컬 잠금 파일이다.

운영 배포 준비에서 `exceljs` 4.4.0과 전용 `uuid` 재정의를 제거하고, 읽기 전용 XLSX 파서를 위한 `fflate` 0.8.3과 `@xmldom/xmldom` 0.9.12를 추가했다.

## 이번 점검 자체의 수정·정리

| 파일 | 변경 |
|---|---|
| `README.md` | 운영·문의 상태, 도구 목록과 읽기 전용 점검 명령 갱신 |
| `AGENTS.md` | Next.js 16.5.0 CLI가 생성한 업그레이드 알림 블록 추가 |
| `CLAUDE.md` | 현재 스택 버전과 점검 문서, 마이그레이션 확인 명령 갱신 |
| `docs/STATUS.md` | 오래된 DB·일정 알림 상태 정정. 도메인·메일·AI 연동 상태 추가 |
| `docs/NEXT-STEPS.md` | 이미 적용된 항목을 완료로 옮기고 외부 대기와 기술 작업의 완료 조건 명시 |
| `docs/AI-MODELS.md` | 서버 모델 경로와 사용자 구독 연결 상태 기록 |
| `docs/AI-OPERATIONS.md` | 관리자 사용량·운영 데이터의 실제 DB 이력 연결 |
| `docs/ARCHITECTURE.md` | DB 0001~0056, 일정 알림, 시험 준비실, 로컬 ChatGPT 경계 정정 |
| `docs/CALENDAR-INTEGRATION.md` | 읽기 전용 일정 구독의 이력과 외부 수신 검증 구분 |
| `docs/PRODUCT.md` | 최근 구현 현황과 과거 전략·모델 가설 구분 |
| `docs/PROMPTS.md` | 과제 프롬프트 4종과 요약 후 선택 출제 연결 기록 |
| `docs/EXECUTION-WORKFLOW.md` | 당시 실행 결과와 현행 작업 목록 연결 |
| `docs/TOOLCHAIN.md` | 버전 갱신, 검증 도구, 의존성 보안 및 보류 사유 추가 |
| `docs/design/DESIGN.md` | 삭제된 도구 카드 참조를 현행 화면으로 교체 |
| `docs/design/DYNAMIC-CANDIDATES.md` | 저장소 내부 코드 파일로 향하는 상대 링크 8개 수정 |
| `.claude/agents/_GUARDS.md` | 잘못된 상대 링크 2개 수정과 모델·학습 보조 규칙의 현재 기준 연결 |
| `docs/audit/2026-12-05-workspace-refresh.md` | 운영, 로컬 기능, 신청, 품질 검증 기록 추가 |
| `docs/audit/2026-12-05-change-inventory.md` | 파일별 추가·수정·삭제와 라이브러리 전후 버전 기록 추가 |
| `src/app/dashboard/tools/page.tsx` | 카테고리와 함께 쓰는 도구 검색, 키보드 포커스, 결과 없음·검색 초기화 |
| `e2e/tool-conversations.spec.ts` | 도구 11개와 검색·필터 동시 적용 회귀 추가 |
| `e2e/assignment-deliverables.spec.ts` | 과제 API 응답을 재현하는 브라우저 검사에서 서비스워커 개입 차단 |
| `e2e/study-library.spec.ts` | 첫 자료의 진행 안내를 현행 화면 문구와 대조 |
| `scripts/check-docs.mjs` | 감사 기록, 프롬프트, 에이전트 문서를 포함한 내부 링크 자동 순회 |
| `scripts/verify-migrations.mjs` | 현행 마이그레이션 전체의 읽기 전용 상태 확인. 이전 실계정 쓰기 제거 |
| `scripts/verify-env.mjs` | 권한 정책으로 막힌 조회와 연결 오류 구분 |
| `scripts/run-e2e-supabase-stub.mjs` · `playwright.config.ts` | 브라우저 모의 실행에 쓰는 로컬 응답 서버를 설정해 DNS·연결 오류 재시도 제거 |
| `package.json` · `package-lock.json` | 검증 명령 등록과 18개 직접 의존성 버전 갱신 |
| `vitest.config.ts` → `vitest.config.mts` | ESM으로 교체 |
| `biome.json` | 새 CLI 스키마와 일치시키고 기존 Markdown 레이아웃 유지 |
| `.github/workflows/quality.yml` | 브라우저의 모의 검증에 로컬 응답 서버 사용 |
| `src/app/globals.css` | 색상 기본 규칙을 포커스 규칙 앞에 배치 |
| `.gitignore` | 재생성되는 Python 바이트코드 추적 방지 |
| `scripts/__pycache__/fetch-academic-calendars.cpython-314.pyc` | 재생성 가능한 로컬 캐시 1개 삭제 |
| `src/lib/parsers/office.ts` · `src/lib/parsers/xlsx-grid.ts` | 일반 문서 텍스트와 시간표·셀 좌표 추출에 읽기 전용 XLSX 파서 연결 |
| `src/lib/parsers/xlsx-reader.ts` · `src/lib/parsers/xlsx-reader.test.ts` | 병합 셀, 캐시된 수식 값, 날짜, 문자열과 압축 해제 한도 처리 및 검사 |
| `src/lib/parsers/office.test.ts` · `src/lib/parsers/xlsx-grid.test.ts` · `src/lib/parsers/xlsx-fixture.ts` | ExcelJS 테스트 의존성을 제거하고 생성한 XLSX 파일로 회귀 검사 |

다음 코드 6개는 기존 동작을 보존하면서 Biome의 가져오기 정렬·포맷만 적용했다.

- `src/app/api/events/draft/route.ts`
- `src/app/api/quiz/[id]/past-attempts/route.ts`
- `src/app/dashboard/study/[course]/[material]/resummarize-panel.tsx`
- `src/app/dashboard/study/[course]/[material]/summarize-with-styles.tsx`
- `src/lib/services/summarize.ts`
- `src/lib/services/timetable-image-check.ts`

## 일본어 학습 스튜디오 되돌리기

커밋 `f4d5db4`에는 아래 파일 변경이 포함된다.

- 수정 · `README.md`
- 삭제 · `docs/JAPANESE-STUDIO.md`
- 삭제 · `e2e/japanese-studio.spec.ts`
- 수정 · `scripts/check-docs.mjs`
- 삭제 · `src/app/dashboard/tools/japanese/audio.ts`
- 삭제 · `src/app/dashboard/tools/japanese/page.tsx`
- 삭제 · `src/app/dashboard/tools/japanese/studio.module.css`
- 삭제 · `src/app/dashboard/tools/japanese/studio.tsx`
- 삭제 · `src/app/dashboard/tools/japanese/wordbook.tsx`
- 수정 · `src/app/dashboard/tools/page.tsx`
- 수정 · `src/components/command-palette.tsx`
- 삭제 · `src/lib/japanese/campus.ts`
- 삭제 · `src/lib/japanese/curriculum.test.ts`
- 삭제 · `src/lib/japanese/curriculum.ts`
- 삭제 · `src/lib/japanese/daily-life.ts`
- 삭제 · `src/lib/japanese/foundation-readings.ts`
- 삭제 · `src/lib/japanese/foundation.ts`
- 삭제 · `src/lib/japanese/independent.ts`
- 삭제 · `src/lib/japanese/kana.ts`
- 삭제 · `src/lib/japanese/progress.ts`
- 삭제 · `src/lib/japanese/types.ts`
- 삭제 · `src/lib/japanese/wordbook.ts`

## 점검 시작 당시의 작업 트리

기준 커밋은 `f4d5db4`다. 작업 트리에 있던 파일 단위의 추가 247개, 수정 248개, 삭제 1개를 기록했다. 운영 반영 근거는 [운영 점검](2026-12-05-workspace-refresh.md)에 기록했다.

### .claude

- 수정 · `.claude/settings.json`

### .github

- 수정 · `.github/workflows/quality.yml`

### docs

- 수정 · `docs/AI-MODELS.md`
- 추가 · `docs/AI-OPERATIONS.md`
- 수정 · `docs/ARCHITECTURE.md`
- 추가 · `docs/CALENDAR-INTEGRATION.md`
- 수정 · `docs/EXECUTION-WORKFLOW.md`
- 추가 · `docs/INCIDENT-RESPONSE.md`
- 수정 · `docs/NEXT-STEPS.md`
- 수정 · `docs/PROMPTS.md`
- 수정 · `docs/PUSH-REMINDERS.md`
- 추가 · `docs/SECURITY-OPERATIONS.md`
- 수정 · `docs/STATUS.md`
- 수정 · `docs/STUDY-PLANS.md`
- 추가 · `docs/TOOLCHAIN.md`
- 수정 · `docs/audit/2026-10-15-release.md`
- 추가 · `docs/audit/2026-11-14-assignment-quality.md`
- 추가 · `docs/audit/2026-11-14-timetable-image-stress.md`
- 추가 · `docs/audit/2026-11-15-assignment-chat-tools.md`
- 추가 · `docs/audit/2026-11-15-pdf-assignment.md`
- 수정 · `docs/design/ARCH-CAMPUS-STYLE.md`
- 추가 · `docs/diagnostics/2026-10-18-upload-recovery.md`
- 추가 · `docs/diagnostics/2026-10-19-course-exam.md`
- 추가 · `docs/diagnostics/2026-10-19-exam-enhancements.md`
- 추가 · `docs/diagnostics/2026-10-19-release-adversarial.md`
- 추가 · `docs/diagnostics/2026-10-20-ai-efficiency.md`
- 추가 · `docs/diagnostics/2026-10-20-ai-validation.md`
- 추가 · `docs/diagnostics/2026-10-20-past-exams.md`
- 추가 · `docs/diagnostics/2026-10-20-production.md`

### e2e

- 추가 · `e2e/assignment-deliverables.spec.ts`
- 추가 · `e2e/calendar-integration.spec.ts`
- 추가 · `e2e/calendar-text-entry.spec.ts`
- 추가 · `e2e/campus-search.spec.ts`
- 수정 · `e2e/campus-timetable.spec.ts`
- 추가 · `e2e/exam-settings.spec.ts`
- 추가 · `e2e/home-today.spec.ts`
- 수정 · `e2e/material-view-accessibility.spec.ts`
- 추가 · `e2e/operation-report.spec.ts`
- 수정 · `e2e/recovery-flows.spec.ts`
- 수정 · `e2e/study-workspace.spec.ts`
- 추가 · `e2e/submission-review.spec.ts`
- 수정 · `e2e/timetable-details.spec.ts`
- 추가 · `e2e/timetable-import.spec.ts`
- 추가 · `e2e/tool-conversations.spec.ts`

### public

- 수정 · `public/sw.js`

### scripts

- 추가 · `scripts/__pycache__/fetch-academic-calendars.cpython-314.pyc`
- 수정 · `scripts/configure-job-worker.mjs`
- 추가 · `scripts/fetch-academic-calendars.py`
- 추가 · `scripts/fetch-universities.py`
- 추가 · `scripts/seed-university-data.mjs`
- 추가 · `scripts/test-course-exams-db.mjs`
- 추가 · `scripts/test-course-exams.mjs`
- 수정 · `scripts/test-db-security.mjs`
- 추가 · `scripts/test-exam-enhancements-db.mjs`
- 추가 · `scripts/test-exam-enhancements.mjs`
- 추가 · `scripts/test-material-uploads.mjs`
- 추가 · `scripts/test-past-exams.mjs`
- 추가 · `scripts/test-quiz-composition.mjs`
- 추가 · `scripts/test-release-adversarial.mjs`
- 추가 · `scripts/test-release-real-files.mjs`
- 추가 · `scripts/test-release-upload-ux.mjs`
- 추가 · `scripts/verify-vercel-release.mjs`

### services

- 수정 · `services/hwp-converter/Dockerfile`
- 수정 · `services/hwp-converter/README.md`
- 수정 · `services/hwp-converter/package-lock.json`
- 수정 · `services/hwp-converter/server.js`

### src/app

- 수정 · `src/app/globals.css`
- 수정 · `src/app/page.tsx`

### src/app/admin

- 수정 · `src/app/admin/access.test.ts`
- 추가 · `src/app/admin/auto-refresh.tsx`
- 추가 · `src/app/admin/incidents/incident-recovery.tsx`
- 추가 · `src/app/admin/incidents/incident-status.tsx`
- 추가 · `src/app/admin/incidents/page.tsx`
- 수정 · `src/app/admin/jobs/page.tsx`
- 수정 · `src/app/admin/layout.tsx`
- 추가 · `src/app/admin/page.tsx`
- 추가 · `src/app/admin/usage/page.tsx`

### src/app/api

- 수정 · `src/app/api/account/route.ts`
- 수정 · `src/app/api/admin/feedback/[id]/route.ts`
- 추가 · `src/app/api/admin/feedback/analyze/route.test.ts`
- 수정 · `src/app/api/admin/feedback/analyze/route.ts`
- 추가 · `src/app/api/admin/incidents/[id]/files/[key]/route.test.ts`
- 추가 · `src/app/api/admin/incidents/[id]/files/[key]/route.ts`
- 추가 · `src/app/api/admin/incidents/[id]/recover/route.ts`
- 추가 · `src/app/api/admin/incidents/[id]/route.test.ts`
- 추가 · `src/app/api/admin/incidents/[id]/route.ts`
- 추가 · `src/app/api/calendar/feed/[token]/route.test.ts`
- 추가 · `src/app/api/calendar/feed/[token]/route.ts`
- 추가 · `src/app/api/calendar/subscription/route.ts`
- 수정 · `src/app/api/chat/free/route.ts`
- 수정 · `src/app/api/chat/threads/[id]/messages/route.ts`
- 추가 · `src/app/api/courses/[id]/exam-instructions/route.ts`
- 추가 · `src/app/api/courses/[id]/exam-plan/route.ts`
- 추가 · `src/app/api/courses/[id]/exam-practice/route.ts`
- 추가 · `src/app/api/courses/[id]/exam-profile/route.ts`
- 추가 · `src/app/api/courses/[id]/exam-progress/route.ts`
- 추가 · `src/app/api/courses/[id]/exam-sets/route.ts`
- 추가 · `src/app/api/courses/[id]/materials/route.ts`
- 수정 · `src/app/api/courses/[id]/route.ts`
- 추가 · `src/app/api/courses/semester/route.ts`
- 추가 · `src/app/api/dev/local-chatgpt/route.ts`
- 수정 · `src/app/api/events/[id]/route.ts`
- 수정 · `src/app/api/events/draft/route.ts`
- 수정 · `src/app/api/events/route.ts`
- 추가 · `src/app/api/events/search/route.ts`
- 수정 · `src/app/api/export/archive/route.ts`
- 수정 · `src/app/api/export/calendar/route.ts`
- 수정 · `src/app/api/internal/material-jobs/recover/route.test.ts`
- 수정 · `src/app/api/internal/material-jobs/recover/route.ts`
- 수정 · `src/app/api/jobs/active/route.ts`
- 추가 · `src/app/api/materials/[id]/core-summary/route.ts`
- 수정 · `src/app/api/materials/[id]/exam-extract/route.ts`
- 수정 · `src/app/api/materials/[id]/original-url/route.ts`
- 수정 · `src/app/api/materials/[id]/quiz/route.ts`
- 수정 · `src/app/api/materials/[id]/route.ts`
- 수정 · `src/app/api/materials/[id]/summarize/route.ts`
- 수정 · `src/app/api/materials/finalize-merged/route.ts`
- 추가 · `src/app/api/materials/finalize/route.test.ts`
- 수정 · `src/app/api/materials/finalize/route.ts`
- 수정 · `src/app/api/materials/route.ts`
- 추가 · `src/app/api/materials/search/route.ts`
- 수정 · `src/app/api/materials/upload-url/route.ts`
- 추가 · `src/app/api/operation-reports/route.test.ts`
- 추가 · `src/app/api/operation-reports/route.ts`
- 수정 · `src/app/api/quiz/[id]/grade-one/route.ts`
- 추가 · `src/app/api/quiz/[id]/past-attempts/route.ts`
- 수정 · `src/app/api/quiz/[id]/self-assess/route.test.ts`
- 수정 · `src/app/api/quiz/[id]/self-assess/route.ts`
- 수정 · `src/app/api/quiz/[id]/submit/route.ts`
- 수정 · `src/app/api/quiz/route.ts`
- 수정 · `src/app/api/summarize/route.ts`
- 수정 · `src/app/api/syllabus/route.ts`
- 수정 · `src/app/api/timetable/confirm/route.ts`
- 수정 · `src/app/api/timetable/route.ts`
- 추가 · `src/app/api/tools/assignment-source/[id]/route.ts`
- 추가 · `src/app/api/tools/assignment-state/route.ts`
- 추가 · `src/app/api/tools/conversations/[id]/export/route.ts`
- 추가 · `src/app/api/tools/conversations/[id]/route.ts`
- 추가 · `src/app/api/tools/conversations/[id]/turns/route.ts`
- 추가 · `src/app/api/tools/conversations/route.ts`
- 추가 · `src/app/api/universities/route.ts`
- 추가 · `src/app/api/wizards/assignment/brief/route.ts`
- 추가 · `src/app/api/wizards/assignment/chat/route.ts`
- 추가 · `src/app/api/wizards/assignment/extract/route.ts`
- 추가 · `src/app/api/wizards/assignment/submission-review/route.ts`
- 수정 · `src/app/api/wizards/presentation/route.ts`
- 수정 · `src/app/api/wizards/report-checklist/route.ts`
- 수정 · `src/app/api/wizards/report-structure/route.ts`

### src/app/dashboard

- 수정 · `src/app/dashboard/bottom-cards.tsx`
- 추가 · `src/app/dashboard/calendar/academic-calendar-status.tsx`
- 수정 · `src/app/dashboard/calendar/ai-draft-panel.tsx`
- 수정 · `src/app/dashboard/calendar/ai-entry-card.tsx`
- 추가 · `src/app/dashboard/calendar/calendar-agenda.tsx`
- 수정 · `src/app/dashboard/calendar/calendar-board.tsx`
- 추가 · `src/app/dashboard/calendar/calendar-links-dialog.tsx`
- 추가 · `src/app/dashboard/calendar/calendar-search-dialog.tsx`
- 추가 · `src/app/dashboard/calendar/calendar-study.ts`
- 추가 · `src/app/dashboard/calendar/event-color-field.tsx`
- 추가 · `src/app/dashboard/calendar/event-conflict-notice.tsx`
- 수정 · `src/app/dashboard/calendar/import/timetable-import-flow.tsx`
- 수정 · `src/app/dashboard/calendar/page.tsx`
- 수정 · `src/app/dashboard/calendar/views/day-view.tsx`
- 추가 · `src/app/dashboard/calendar/views/shared/event-span-grid.tsx`
- 수정 · `src/app/dashboard/calendar/views/shared/time-grid.test.ts`
- 수정 · `src/app/dashboard/calendar/views/shared/time-grid.ts`
- 수정 · `src/app/dashboard/calendar/views/week-view.tsx`
- 수정 · `src/app/dashboard/calendar/views/year-view.tsx`
- 수정 · `src/app/dashboard/campus.module.css`
- 수정 · `src/app/dashboard/chat/chat-view.tsx`
- 수정 · `src/app/dashboard/course-sheet.tsx`
- 수정 · `src/app/dashboard/dashboard-client.tsx`
- 수정 · `src/app/dashboard/history/[gid]/page.tsx`
- 수정 · `src/app/dashboard/page.tsx`
- 수정 · `src/app/dashboard/quiz/[quizId]/page.tsx`
- 수정 · `src/app/dashboard/quiz/[quizId]/quiz-result-view.tsx`
- 수정 · `src/app/dashboard/quiz/[quizId]/quiz-solver.tsx`
- 수정 · `src/app/dashboard/quiz/[quizId]/result/[attemptId]/page.tsx`
- 수정 · `src/app/dashboard/quiz/[quizId]/review/page.tsx`
- 수정 · `src/app/dashboard/quiz/[quizId]/wrong/page.tsx`
- 수정 · `src/app/dashboard/quiz/new-quiz-launcher.tsx`
- 수정 · `src/app/dashboard/quiz/page.tsx`
- 수정 · `src/app/dashboard/quiz/quiz-term-switcher.tsx`
- 수정 · `src/app/dashboard/quiz/quizzes-grid.tsx`
- 수정 · `src/app/dashboard/review/page.tsx`
- 추가 · `src/app/dashboard/settings/local-chatgpt-settings.tsx`
- 수정 · `src/app/dashboard/settings/page.tsx`
- 수정 · `src/app/dashboard/spine-card.tsx`
- 수정 · `src/app/dashboard/study/[course]/[material]/download-summary-button.tsx`
- 수정 · `src/app/dashboard/study/[course]/[material]/exam-question-row.tsx`
- 수정 · `src/app/dashboard/study/[course]/[material]/extract-exam-view.tsx`
- 수정 · `src/app/dashboard/study/[course]/[material]/generate-button.tsx`
- 수정 · `src/app/dashboard/study/[course]/[material]/generate-form.tsx`
- 추가 · `src/app/dashboard/study/[course]/[material]/jump-to-material-bottom.tsx`
- 수정 · `src/app/dashboard/study/[course]/[material]/material-view.tsx`
- 수정 · `src/app/dashboard/study/[course]/[material]/page.tsx`
- 수정 · `src/app/dashboard/study/[course]/[material]/replace-failed-material.tsx`
- 수정 · `src/app/dashboard/study/[course]/[material]/resummarize-panel.tsx`
- 수정 · `src/app/dashboard/study/[course]/[material]/split-control.tsx`
- 수정 · `src/app/dashboard/study/[course]/[material]/summarize-now-button.tsx`
- 수정 · `src/app/dashboard/study/[course]/[material]/summarize-with-styles.tsx`
- 수정 · `src/app/dashboard/study/[course]/[material]/summary-column.tsx`
- 수정 · `src/app/dashboard/study/[course]/[material]/summary-loading.tsx`
- 수정 · `src/app/dashboard/study/[course]/course.module.css`
- 추가 · `src/app/dashboard/study/[course]/exam/exam-details.tsx`
- 추가 · `src/app/dashboard/study/[course]/exam/exam-editor.tsx`
- 추가 · `src/app/dashboard/study/[course]/exam/exam-scope.tsx`
- 추가 · `src/app/dashboard/study/[course]/exam/exam-weaknesses.tsx`
- 추가 · `src/app/dashboard/study/[course]/exam/exam.module.css`
- 추가 · `src/app/dashboard/study/[course]/exam/instruction-review.tsx`
- 추가 · `src/app/dashboard/study/[course]/exam/page.tsx`
- 수정 · `src/app/dashboard/study/[course]/materials-grid.tsx`
- 수정 · `src/app/dashboard/study/[course]/page.tsx`
- 수정 · `src/app/dashboard/study/[course]/upload-zone.tsx`
- 수정 · `src/app/dashboard/study/add-personal-button.tsx`
- 수정 · `src/app/dashboard/study/page.tsx`
- 수정 · `src/app/dashboard/study/study-workspace.tsx`
- 수정 · `src/app/dashboard/study/study.module.css`
- 추가 · `src/app/dashboard/study/unassigned/page.tsx`
- 수정 · `src/app/dashboard/timetable-hero.module.css`
- 수정 · `src/app/dashboard/timetable-hero.tsx`
- 수정 · `src/app/dashboard/today/page.tsx`
- 수정 · `src/app/dashboard/today/today-overview.tsx`
- 수정 · `src/app/dashboard/today/today.module.css`
- 추가 · `src/app/dashboard/tools/assignment-chat/page.tsx`
- 추가 · `src/app/dashboard/tools/assignment-chat/workspace.tsx`
- 추가 · `src/app/dashboard/tools/assignment/assignment-storage.ts`
- 추가 · `src/app/dashboard/tools/assignment/deadline.tsx`
- 추가 · `src/app/dashboard/tools/assignment/page.tsx`
- 추가 · `src/app/dashboard/tools/assignment/workspace.tsx`
- 수정 · `src/app/dashboard/tools/book-review/page.tsx`
- 추가 · `src/app/dashboard/tools/custom/custom-tools.tsx`
- 추가 · `src/app/dashboard/tools/custom/page.tsx`
- 수정 · `src/app/dashboard/tools/exam-cram/page.tsx`
- 수정 · `src/app/dashboard/tools/page.tsx`
- 수정 · `src/app/dashboard/tools/presentation/page.tsx`
- 수정 · `src/app/dashboard/tools/presentation/wizard.tsx`
- 수정 · `src/app/dashboard/tools/report-checklist/page.tsx`
- 수정 · `src/app/dashboard/tools/report-checklist/wizard.tsx`
- 수정 · `src/app/dashboard/tools/report-structure/page.tsx`
- 수정 · `src/app/dashboard/tools/report-structure/wizard.tsx`
- 추가 · `src/app/dashboard/tools/report-structure/work-controls.tsx`
- 추가 · `src/app/dashboard/tools/submission-review/page.tsx`
- 추가 · `src/app/dashboard/tools/submission-review/review-form.tsx`
- 추가 · `src/app/dashboard/tools/tool-catalog.ts`
- 추가 · `src/app/dashboard/tools/tool-workbench.tsx`
- 삭제 · `src/app/dashboard/tools/tools-entry-card.tsx`
- 추가 · `src/app/dashboard/tools/tools-recent.tsx`

### src/app/dev

- 수정 · `src/app/dev/campus-preview/page.tsx`
- 수정 · `src/app/dev/landing-material-preview/page.tsx`

### src/app/onboarding

- 수정 · `src/app/onboarding/actions.ts`
- 수정 · `src/app/onboarding/onboarding-form.tsx`

### src/app/privacy

- 수정 · `src/app/privacy/page.tsx`

### src/components

- 수정 · `src/components/command-palette.tsx`
- 수정 · `src/components/confirm-dialog.tsx`
- 수정 · `src/components/dashboard-scroll-reset.tsx`
- 추가 · `src/components/exam-rubric-feedback.tsx`
- 수정 · `src/components/global-topbar.tsx`
- 수정 · `src/components/jobs-dock.tsx`
- 추가 · `src/components/learning-folder-card.tsx`
- 수정 · `src/components/mobile-nav.tsx`
- 수정 · `src/components/modal.tsx`
- 추가 · `src/components/operation-report.tsx`
- 수정 · `src/components/popover.tsx`
- 추가 · `src/components/quiz-composition-editor.tsx`
- 추가 · `src/components/quiz-passage.test.ts`
- 추가 · `src/components/quiz-passage.tsx`
- 추가 · `src/components/quiz-visual.tsx`
- 수정 · `src/components/search-trigger.tsx`
- 추가 · `src/components/summary-scope-picker.tsx`
- 추가 · `src/components/type-in-text.module.css`
- 추가 · `src/components/type-in-text.tsx`
- 추가 · `src/components/university-picker.tsx`
- 추가 · `src/components/wizard-draft.tsx`

### src/lib

- 수정 · `src/lib/ai-budget.test.ts`
- 수정 · `src/lib/ai-budget.ts`
- 추가 · `src/lib/assignment-brief-bullets.test.ts`
- 추가 · `src/lib/assignment-brief-bullets.ts`
- 추가 · `src/lib/assignment-chat.ts`
- 추가 · `src/lib/assignment-deadline.test.ts`
- 추가 · `src/lib/assignment-deadline.ts`
- 추가 · `src/lib/assignment-draft-review.ts`
- 추가 · `src/lib/assignment-evidence.test.ts`
- 추가 · `src/lib/assignment-evidence.ts`
- 추가 · `src/lib/assignment-export.ts`
- 추가 · `src/lib/assignment-pptx.ts`
- 추가 · `src/lib/assignment-submission.test.ts`
- 추가 · `src/lib/assignment-submission.ts`
- 추가 · `src/lib/assignment-types.ts`
- 추가 · `src/lib/assignment-word.ts`
- 추가 · `src/lib/assignment-workspace-client.ts`
- 추가 · `src/lib/assignment-workspace.ts`
- 수정 · `src/lib/attempt-results.ts`
- 수정 · `src/lib/audit.ts`
- 추가 · `src/lib/calendar-event-style.ts`
- 추가 · `src/lib/calendar-layers.ts`
- 추가 · `src/lib/calendar-repetition.test.ts`
- 추가 · `src/lib/calendar-repetition.ts`
- 수정 · `src/lib/classify-material.test.ts`
- 수정 · `src/lib/classify-material.ts`
- 수정 · `src/lib/claude-structured.test.ts`
- 수정 · `src/lib/claude.ts`
- 추가 · `src/lib/core-summary.ts`
- 추가 · `src/lib/course-exam-http.ts`
- 추가 · `src/lib/course-exam.test.ts`
- 추가 · `src/lib/course-exam.ts`
- 수정 · `src/lib/course-palette.ts`
- 추가 · `src/lib/exam-arithmetic.ts`
- 추가 · `src/lib/exam-enhancements.test.ts`
- 추가 · `src/lib/exam-feedback.ts`
- 추가 · `src/lib/exam-instructions.ts`
- 추가 · `src/lib/exam-progress.ts`
- 추가 · `src/lib/exam-source.ts`
- 수정 · `src/lib/format-event.ts`
- 수정 · `src/lib/ical.test.ts`
- 수정 · `src/lib/ical.ts`
- 수정 · `src/lib/job-checkpoints.ts`
- 추가 · `src/lib/llm-efficiency.test.ts`
- 추가 · `src/lib/llm-efficiency.ts`
- 추가 · `src/lib/local-chatgpt.ts`
- 추가 · `src/lib/merge-files.test.ts`
- 수정 · `src/lib/merge-files.ts`
- 수정 · `src/lib/monthly-budget-guard.test.ts`
- 추가 · `src/lib/operation-incident.ts`
- 추가 · `src/lib/past-exam-progress.test.ts`
- 추가 · `src/lib/past-exam-progress.ts`
- 추가 · `src/lib/past-exam.test.ts`
- 추가 · `src/lib/past-exam.ts`
- 추가 · `src/lib/prompt-quality-rules.ts`
- 수정 · `src/lib/prompt-safety.test.ts`
- 수정 · `src/lib/prompt-safety.ts`
- 수정 · `src/lib/prompts.ts`
- 수정 · `src/lib/push.ts`
- 수정 · `src/lib/quiz-blueprint.test.ts`
- 수정 · `src/lib/quiz-blueprint.ts`
- 추가 · `src/lib/quiz-composition.test.ts`
- 추가 · `src/lib/quiz-composition.ts`
- 수정 · `src/lib/quiz-generation-schema.ts`
- 추가 · `src/lib/quiz-passage.ts`
- 추가 · `src/lib/quiz-visual.ts`
- 수정 · `src/lib/schemas.test.ts`
- 수정 · `src/lib/schemas.ts`
- 수정 · `src/lib/source-grounding.test.ts`
- 수정 · `src/lib/source-grounding.ts`
- 추가 · `src/lib/storage.test.ts`
- 수정 · `src/lib/storage.ts`
- 추가 · `src/lib/study-period.ts`
- 추가 · `src/lib/summary-scope.test.ts`
- 추가 · `src/lib/summary-scope.ts`
- 추가 · `src/lib/summary-source-segments.test.ts`
- 추가 · `src/lib/summary-source-segments.ts`
- 수정 · `src/lib/timetable-grid.test.ts`
- 수정 · `src/lib/timetable-grid.ts`
- 수정 · `src/lib/timetable-validation.test.ts`
- 수정 · `src/lib/timetable-validation.ts`
- 수정 · `src/lib/tokens.test.ts`
- 수정 · `src/lib/tokens.ts`
- 추가 · `src/lib/tool-conversations.ts`
- 추가 · `src/lib/university.ts`
- 추가 · `src/lib/upload-finalization.test.ts`
- 추가 · `src/lib/upload-finalization.ts`
- 추가 · `src/lib/upload-policy.test.ts`
- 추가 · `src/lib/upload-policy.ts`
- 수정 · `src/lib/validate-quiz.test.ts`
- 수정 · `src/lib/validate-quiz.ts`
- 추가 · `src/lib/wizard-limits.ts`

### src/lib/auth

- 추가 · `src/lib/auth/admin-assurance.ts`

### src/lib/data

- 수정 · `src/lib/data/activity.ts`
- 추가 · `src/lib/data/admin-ai-usage.ts`
- 수정 · `src/lib/data/attempts.ts`
- 추가 · `src/lib/data/calendar-export.ts`
- 추가 · `src/lib/data/course-exams.ts`
- 수정 · `src/lib/data/events.ts`
- 추가 · `src/lib/data/incident-source-files.ts`
- 추가 · `src/lib/data/material-registrations.test.ts`
- 추가 · `src/lib/data/material-registrations.ts`
- 수정 · `src/lib/data/materials.ts`
- 추가 · `src/lib/data/operation-incidents.ts`
- 수정 · `src/lib/data/profile.ts`
- 추가 · `src/lib/data/quiz-visual-flow.test.ts`
- 수정 · `src/lib/data/quizzes.ts`
- 수정 · `src/lib/data/reviews.ts`
- 수정 · `src/lib/data/semester-safety.ts`
- 추가 · `src/lib/data/tool-conversations.ts`
- 추가 · `src/lib/data/universities.ts`

### src/lib/eval

- 추가 · `src/lib/eval/assignment-quality.integration.test.ts`
- 추가 · `src/lib/eval/fixtures/course-exam.ts`
- 수정 · `src/lib/eval/prompt-tools.integration.test.ts`
- 수정 · `src/lib/eval/quiz-prompt-contract.test.ts`
- 수정 · `src/lib/eval/wizard-upgrade.integration.test.ts`

### src/lib/parsers

- 추가 · `src/lib/parsers/cache.test.ts`
- 추가 · `src/lib/parsers/cache.ts`
- 추가 · `src/lib/parsers/cached-document.test.ts`
- 추가 · `src/lib/parsers/content.test.ts`
- 추가 · `src/lib/parsers/content.ts`
- 수정 · `src/lib/parsers/image.test.ts`
- 수정 · `src/lib/parsers/image.ts`
- 수정 · `src/lib/parsers/index.ts`
- 수정 · `src/lib/parsers/pdf-file.test.ts`
- 수정 · `src/lib/parsers/pdf-grid.test.ts`
- 수정 · `src/lib/parsers/pdf-grid.ts`
- 수정 · `src/lib/parsers/pdf-ocr.integration.test.ts`
- 수정 · `src/lib/parsers/pdf.test.ts`
- 수정 · `src/lib/parsers/pdf.ts`
- 수정 · `src/lib/parsers/types.ts`
- 추가 · `src/lib/parsers/usage.test.ts`
- 추가 · `src/lib/parsers/usage.ts`

### src/lib/services

- 추가 · `src/lib/services/assignment-brief.ts`
- 추가 · `src/lib/services/assignment-chat.test.ts`
- 추가 · `src/lib/services/assignment-chat.ts`
- 추가 · `src/lib/services/assignment-pdf.ts`
- 추가 · `src/lib/services/assignment-review.ts`
- 수정 · `src/lib/services/book-review.ts`
- 추가 · `src/lib/services/core-summary.ts`
- 추가 · `src/lib/services/course-exam.test.ts`
- 추가 · `src/lib/services/course-exam.ts`
- 추가 · `src/lib/services/dispatch-material-job.test.ts`
- 추가 · `src/lib/services/dispatch-material-job.ts`
- 추가 · `src/lib/services/draft-constraints.ts`
- 수정 · `src/lib/services/exam-cram.ts`
- 추가 · `src/lib/services/exam-draft-cache.test.ts`
- 추가 · `src/lib/services/exam-draft-cache.ts`
- 수정 · `src/lib/services/exam-extract.ts`
- 추가 · `src/lib/services/exam-instructions.ts`
- 추가 · `src/lib/services/exam-plan.test.ts`
- 추가 · `src/lib/services/exam-plan.ts`
- 수정 · `src/lib/services/exam-solve.ts`
- 수정 · `src/lib/services/grade-quiz-llm.test.ts`
- 수정 · `src/lib/services/grade-quiz-llm.ts`
- 수정 · `src/lib/services/grade-quiz.ts`
- 수정 · `src/lib/services/presentation.ts`
- 수정 · `src/lib/services/push-reminders.ts`
- 수정 · `src/lib/services/quiz-generation.test.ts`
- 수정 · `src/lib/services/quiz-verifier.test.ts`
- 수정 · `src/lib/services/quiz-verifier.ts`
- 수정 · `src/lib/services/quiz.ts`
- 수정 · `src/lib/services/recover-material-job.test.ts`
- 수정 · `src/lib/services/recover-material-job.ts`
- 수정 · `src/lib/services/report-checklist.ts`
- 수정 · `src/lib/services/report-structure.ts`
- 추가 · `src/lib/services/save-past-attempt.ts`
- 추가 · `src/lib/services/semantic-dedup.test.ts`
- 수정 · `src/lib/services/semantic-dedup.ts`
- 수정 · `src/lib/services/summarize-persistence.test.ts`
- 수정 · `src/lib/services/summarize.ts`
- 수정 · `src/lib/services/summary-audit.test.ts`
- 수정 · `src/lib/services/summary-audit.ts`
- 수정 · `src/lib/services/summary-source.test.ts`
- 수정 · `src/lib/services/summary-source.ts`
- 수정 · `src/lib/services/syllabus.ts`
- 추가 · `src/lib/services/timetable-image-check.test.ts`
- 추가 · `src/lib/services/timetable-image-check.ts`
- 수정 · `src/lib/services/timetable.ts`
- 추가 · `src/lib/services/tool-prompt-history.test.ts`
- 추가 · `src/lib/services/tool-prompt-history.ts`
- 추가 · `src/lib/services/wizard-sources.test.ts`
- 추가 · `src/lib/services/wizard-sources.ts`

### src/lib/supabase

- 수정 · `src/lib/supabase/admin.ts`
- 수정 · `src/lib/supabase/client.ts`
- 수정 · `src/lib/supabase/server.ts`
- 수정 · `src/lib/supabase/types.ts`

### src/prompts

- 추가 · `src/prompts/assignment-brief.md`
- 추가 · `src/prompts/assignment-chat.md`
- 추가 · `src/prompts/assignment-review.md`
- 추가 · `src/prompts/assignment-submission.md`
- 수정 · `src/prompts/exam-extract.md`
- 추가 · `src/prompts/exam-instructions.md`
- 수정 · `src/prompts/presentation.md`
- 수정 · `src/prompts/quiz-verify.md`
- 수정 · `src/prompts/quiz.md`
- 수정 · `src/prompts/report-checklist.md`
- 수정 · `src/prompts/report-structure.md`
- 수정 · `src/prompts/summarize.md`
- 수정 · `src/prompts/summary-verify.md`
- 수정 · `src/prompts/timetable.md`

### src/prompts/_shared

- 수정 · `src/prompts/_shared/master-rules.md`

### src/proxy.ts

- 수정 · `src/proxy.ts`

### supabase

- 추가 · `supabase/migrations/0044_course_exam_profiles.sql`
- 추가 · `supabase/migrations/0045_named_exam_sets_and_drafts.sql`
- 추가 · `supabase/migrations/0046_calendar_subscriptions.sql`
- 추가 · `supabase/migrations/0047_admin_ai_usage.sql`
- 추가 · `supabase/migrations/0048_operation_incidents.sql`
- 추가 · `supabase/migrations/0049_university_directory.sql`
- 추가 · `supabase/migrations/0050_incident_original_files.sql`
- 추가 · `supabase/migrations/0051_incident_recovery.sql`
- 추가 · `supabase/migrations/0052_restrict_operational_data.sql`
- 추가 · `supabase/migrations/0053_calendar_personal_repeats.sql`
- 추가 · `supabase/migrations/0054_study_periods_and_cleanup.sql`
- 추가 · `supabase/migrations/0055_tool_conversations.sql`
- 추가 · `supabase/migrations/0056_assignment_workspaces.sql`

### 저장소 루트

- 수정 · `CLAUDE.md`
- 수정 · `README.md`
- 수정 · `biome.json`
- 수정 · `next.config.ts`
- 수정 · `package-lock.json`
- 수정 · `package.json`
- 수정 · `vercel.json`
