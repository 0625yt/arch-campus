# 기술 도구와 라이브러리 점검

## 2026-12-10 현재 구성 요약

`package.json` 기준. 아래 11월 16일 표는 당시 기록이며 이후 바뀐 것만 적는다.

- 웹: Next.js 16.5.0, React 19.3.1. AI: AI SDK 6.0.332, Anthropic 어댑터 3.0.142, Google 어댑터 3.0.146. 모델 라우팅은 `src/lib/claude.ts`의 `getModelIdFor()`(요약·문제는 Claude Haiku 5.5, 시험 회고는 Haiku 4.5, 나머지는 Gemini 3.x 위주. 2.5는 정의만 있고, 2026-06-01 종료된 2.0 계열은 없음).
- 문서 처리: OfficeParser 8.4.1. ExcelJS는 제거했고 XLSX는 `fflate`·`@xmldom/xmldom` 기반 자체 파서로 읽는다.
- 학습: ts-fsrs 5.4.2(간격 반복 복습).
- 보안: PR #53에서 자동 보안 스캔을 추가했다([점검 보고서](audit/2026-12-10-privacy-security-audit.md)). 번들 정리는 [성능 점검](audit/2026-12-10-performance-review.md)(PR #54, knip).
- 설치형 앱: `desktop/` Electron, 'Desktop release' 워크플로로 배포([DESKTOP-APP.md](DESKTOP-APP.md)).

### Claude·Codex 작업 도구 (2026-12-10)

- 저장소 `.claude/`: 에이전트 5개(code-reviewer, design-ux-architect, database-optimizer, minimal-change-engineer, sprint-prioritizer)와 `refine-request` 스킬. 에이전트별 모델은 각 파일의 `model:`.
- 켜 두는 것: Supabase 커넥터, superpowers, impeccable·unslop, codex, playwright. 12/9~12/10에 Vercel 커넥터, context7, 쓰지 않는 플러그인을 껐다(Mac Claude Code 새 대화 시작 토큰 기준 약 105k → 85.9k, 사용자 Mac 실측 12/10). 스킬·플러그인·커넥터는 평소 꺼 두고 필요할 때 Claude가 켜고 끈다(CLAUDE.md §11).
- 쓰지 않기로 한 것: claude-mem, graphify, ponytail, Serena, Basic Memory, 21st.dev Magic.
- 역할 분담과 리뷰 규칙: [AGENT-WORKFLOW D절](AGENT-WORKFLOW.md#d-codex-역할-분담-원래-claudemd-10).

2026-11-16 기준으로 저장소의 `package.json`, `package-lock.json`, GitHub Actions, 실행 코드를 확인했다. 최신 공개 버전은 npm 레지스트리에서 확인했고, 변경 판단에는 공식 릴리스와 마이그레이션 문서를 사용했다.

## 2026-11-16 기술 구성

| 영역 | 사용 도구와 역할 |
| --- | --- |
| 웹·배포 | Next.js 16.4.6 App Router, React·React DOM 19.3.1, TypeScript 5.9.3, Vercel |
| UI | Tailwind CSS·PostCSS 플러그인 4.3.5, CSS Modules, Lucide React 1.73.0, 공용 모달과 디자인 토큰 |
| 계정·데이터 | Supabase Auth·Postgres·Storage. `@supabase/ssr` 0.12.7과 `@supabase/supabase-js` 2.119.0 |
| AI | Vercel AI SDK 6.0.332, Anthropic 어댑터 3.0.142, Google 어댑터 3.0.146, Zod 4.6.7. 모델과 비용은 [AI 모델 운영 기준](AI-MODELS.md) 참고 |
| 문서 | React-PDF 10.5.0·PDF.js 5.4.296으로 PDF 표시, unpdf 1.9.1로 텍스트 추출, pdf-lib로 PDF 결합, OfficeParser 8.1.1·Mammoth·ExcelJS로 Office 자료 처리, file-type 22.3.0으로 파일 형식 확인 |
| 운영 | Upstash Redis 1.41.0·Ratelimit 2.2.1, Supabase 공유 제한, 관리자 사용량·오류 이력·제보, Web Push 3.6.7 |
| 검사·자동화 | GitHub Actions Node.js 24, Biome 2.6.8, Vitest 4.1.12, Playwright 1.65.1, axe-core Playwright 4.14.0 |

## 2026-11-16 업데이트

Next.js, AI SDK 6과 공급자 어댑터, Supabase JS, Tailwind, Lucide, unpdf, file-type, Upstash, Biome, Playwright·axe, Vitest를 호환되는 버전대로 올렸다. Vitest의 간접 의존성 Vite는 8.3.8로 해석된다. 업데이트 후 npm 감사에서 보고된 취약점은 0건이다. 잠금 파일은 Node.js 24와 npm 11로 생성했다. [Next.js 릴리스](https://github.com/vercel/next.js/releases/tag/v16.4.6) · [Vitest 릴리스](https://github.com/vitest-dev/vitest/releases/tag/v4.1.12)

AI SDK 7·공급자 어댑터 4, React-PDF 11·PDF.js 6, Vitest 5, Web Push 4, TypeScript 7은 별도 전환 후보로 분리했다. AI SDK 7은 구조화 생성·스트리밍·공급자별 토큰 계측을 함께 검증해야 한다. React-PDF 11은 PDF.js 워커와 폰트·CMap, 원문 인용 페이지를 한 묶음으로 검증한다. OfficeParser 8.4.1도 실제 DOCX·PPTX·XLSX와 Vercel 번들에서 먼저 확인한다. [AI SDK 7 마이그레이션](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0) · [React-PDF 릴리스](https://github.com/wojtekmaj/react-pdf/releases)

## 도입 후보

| 도구 | 이 저장소에서 얻는 것 | 적용 범위 |
| --- | --- | --- |
| GitHub Dependabot | npm과 GitHub Actions 업데이트를 주기적으로 PR로 제안하고 기존 CI에서 검증한다. 추가 서버 없이 시작할 수 있다. | 패치·마이너를 묶고 메이저는 별도 검토. [공식 설정 문서](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference) |
| Renovate | Next·Tailwind처럼 함께 올릴 패키지 그룹과 잠금 파일 갱신 규칙이 더 세밀하다. | 여러 저장소나 복잡한 업데이트 규칙이 필요할 때 비교한다. [공식 규칙 문서](https://docs.renovatebot.com/configuration-options/) |
| Next.js OpenTelemetry | Vercel 요청, API 처리, 외부 API 지연을 한 흐름에서 추적해 재현이 어려운 실패 원인을 찾을 수 있다. | 먼저 업로드·자료 처리의 시간, 상태, 요청 ID로 제한하고 원문과 토큰·서명 URL은 전송하지 않는다. [Next.js 공식 가이드](https://nextjs.org/docs/app/guides/open-telemetry) |

### 2026-11-17 적용

GitHub 저장소에서 Dependabot 알림과 보안 수정 PR 생성을 켰다. 보안 업데이트는 GitHub 기본 브랜치를 기준으로 제안된다. 현재 운영 앱은 별도 소스에서 Vercel로 배포하므로, 보안 PR의 변경을 운영 소스에도 검증해 반영한다. 정기 버전 업데이트 워크플로는 두 소스가 일치할 때 도입한다. [GitHub 보안 업데이트 문서](https://docs.github.com/en/code-security/concepts/supply-chain-security/dependabot-security-updates)

업로드와 문제 생성의 오류는 우선 기존 관리자 오류 이력 및 Vercel 기본 트레이싱에서 확인한다. 별도 OpenTelemetry 내보내기는 수집 대상과 운영 비용을 정할 때 검토한다. [Vercel 트레이싱](https://vercel.com/docs/tracing)

## 2026-12-05 호환 버전 갱신

정확한 버전 전후와 변경 파일은 [변경 목록](audit/2026-12-05-change-inventory.md)을 따른다. Node.js 24.23.0과 npm 11.21.3으로 잠금 파일 생성·검증을 진행했다. Next.js 16.5.0, AI SDK 6과 공급자 어댑터, Supabase JS, Upstash, Office 도구, Biome·Playwright 등 18개 직접 의존성을 갱신했다. [Next.js 릴리스](https://github.com/vercel/next.js/releases/tag/v16.5.0) · [OfficeParser 릴리스](https://github.com/harshankur/officeParser/releases/tag/v8.4.1)

- `npm run check:docs`는 문서·감사 기록·프롬프트·에이전트 가이드에서 상대 파일 링크를 모두 검사한다. Markdown의 표·수동 개행·코드 예제는 원래 레이아웃을 보존하고, 소스에 Biome 검사를 적용한다.
- `npm run verify:migrations`는 `supabase_migrations.schema_migrations`를 읽기 전용으로 조회해 이력 누락과 저장소에 없는 이력을 보고한다. 이전 진단의 실계정 insert 동작을 제거했다.
- Vitest 설정을 ESM 파일 `vitest.config.mts`로 옮겨 향후 Vite 설정 로더 전환 경고를 해소했다.
- CI의 브라우저 검사는 로컬 모의 주소를 사용한다. 화면 테스트에서 다루는 API 응답은 테스트별 fixture로 제공하고, 그 밖의 서버 쿼리는 로컬 응답 서버가 즉시 404로 처리한다. 기본 개발과 인증된 환경 검사는 기존 연결 설정을 사용한다.
- ExcelJS와 전용 `uuid` 재정의를 제거했다. XLSX·XLSM 읽기와 시간표 입력은 `fflate` 0.8.3과 `@xmldom/xmldom` 0.9.12를 사용하는 파서로 처리한다. 교체 후 앱의 운영 의존성 감사에서 0건을 확인했다. HWP 변환 서비스의 Express 4와 의존성 감사 결과는 독립적으로 확인한다. [GitHub 보안 권고](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g)
