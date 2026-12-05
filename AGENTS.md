# AGENTS.md — arch-campus 공통 작업 규칙

Claude Code와 Codex가 함께 따르는 규칙이다. Claude 전용 설정은 [CLAUDE.md](CLAUDE.md)에 있다.
자주 바뀌는 사실(구현 상태·모델·버전·가격)은 여기에 적지 않고 아래 문서를 단일 출처로 본다.

## 0. 시작 전에 읽을 것

| 알고 싶은 것 | 단일 출처 |
|---|---|
| 지금 무엇이 구현·부분 구현·미구현인지 | [docs/STATUS.md](docs/STATUS.md) |
| 다음 작업 우선순위 | [docs/NEXT-STEPS.md](docs/NEXT-STEPS.md) |
| 최근 점검 결과(운영·로컬 검증 범위) | [2026-12-05 점검](docs/audit/2026-12-05-workspace-refresh.md) |
| 작업 순서·검증 명령·재개 위치 | [docs/EXECUTION-WORKFLOW.md](docs/EXECUTION-WORKFLOW.md) |
| AI 모델 기본값·되돌리기 | [docs/AI-MODELS.md](docs/AI-MODELS.md), 코드 `getModelIdFor()` |
| 프롬프트 품질 기준 | [docs/PROMPTS.md](docs/PROMPTS.md) |
| 구조·격리·생성 파이프라인 | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| 디자인 기준 | [docs/design/ARCH-CAMPUS-STYLE.md](docs/design/ARCH-CAMPUS-STYLE.md), [docs/design/DESIGN.md](docs/design/DESIGN.md) §10 AI 티 금지 |
| 제품 목표·범위 | [docs/PRODUCT.md](docs/PRODUCT.md) (상단 구분 노트대로 과거 전략 가설 포함) |
| 컨벤션 | [docs/CONVENTIONS.md](docs/CONVENTIONS.md) |

문서끼리 다르면 코드와 lockfile을 먼저 확인하고, 그다음 날짜가 최신인 문서를 따른다. 어긋난 문서는 같은 작업에서 고치거나 사용자에게 알린다.

**기준 브랜치 (2026-12-05 기록):** `main`은 2026-07-22에 멈춰 있고, 9~11월 작업은 `refactor/model-routing-gemini` → `codex/workflow-reliability` → `codex/security-release-checks` 스택에 있다. 새 작업은 이 스택의 최신 브랜치에서 시작한다. 스택이 `main`에 병합되면 이 문단을 지운다.

## 1. 방향성 가드

새 기능 요청을 받으면 코딩 전에:

1. [STATUS.md](docs/STATUS.md)에서 이미 있는 기능인지 확인한다. 있는 걸 다시 만들지 않는다.
2. PRODUCT.md §2-3(Phase 2~3 확장)이나 NEXT-STEPS의 P3(팀플·진로), 결제·초대처럼 정책이 정해지지 않은 항목이면 "범위 밖인데 지금 할까요?"라고 먼저 묻는다.
3. 방향을 모르겠으면 멈추고 묻는다. 5초 확인이 5시간 복구보다 싸다.

## 2. 스택

- 버전은 `package.json`과 lockfile이 기준이다. 문서의 버전 표기를 믿지 않는다.
- **Next.js (App Router)**: 학습 데이터와 다른 breaking change가 많다. 라우팅·서버 컴포넌트·캐싱 코드를 쓰기 전에 `node_modules/next/dist/docs/`를 먼저 읽는다.
- **Tailwind v4** (`@tailwindcss/postcss`): 외부 폰트(Pretendard CDN) `@import`는 `@import "tailwindcss"` 앞에 둔다.
- **AI SDK**: Vercel AI SDK(`ai`) + `@ai-sdk/anthropic` + `@ai-sdk/google`을 직접 쓴다(AI Gateway 미사용). 새 AI 도구는 [src/lib/claude.ts](src/lib/claude.ts) 패턴을 따른다.
- **Supabase**: Auth + Postgres + Storage + Realtime, RLS 켜짐. service-role 쿼리는 항상 `owner_id`를 세션과 다시 대조한다. 신규 라우트는 [ARCHITECTURE.md §4](docs/ARCHITECTURE.md#4-사용자-격리와-입력-검증)를 따른다.
- 영상 생성(Remotion) 없음. 예전 프로젝트와 혼동하지 않는다.
- **언어**: UI·콘텐츠·프롬프트는 한국어. 변수명·함수명·주석은 영어.
- **반응형 1급**: Mobile(<640)·iPad(768~1024)·Desktop(≥1280)을 똑같이 지원한다.

## 3. AI 모델과 비용

- 실제 모델은 `getModelIdFor()`가 환경변수까지 반영해 정한다. 기본값 표는 [AI-MODELS.md](docs/AI-MODELS.md)만 본다. 이 파일이나 과거 문서의 모델명으로 판단하지 않는다.
- 모델을 바꾸거나 새 AI 호출을 추가하기 전에 비용 영향을 사용자에게 보고하고 확인받는다. 사용자별 월 상한($3)과 비용 예약·정산 흐름을 우회하지 않는다.
- 모델을 추가할 때는 `MODELS` 허용 목록, `modelTier`, `PRICING`, `estimateCost`를 함께 바꾸고 해당 기능의 품질 평가를 돌린다.
- 운영(Vercel) 환경변수는 코드로 확인할 수 없다. 운영 모델을 단정하지 않는다.

## 4. AI 윤리·치팅 라인 (제품의 사활)

학습 보조이지 대신 써주는 AI가 아니다. 다만 "결과물이 안 나오면 학생이 안 쓴다"(2026-05-31 사용자 결정)에 따라 본문 초안 생성은 허용하되, 그대로 제출하지 못하게 4중 가드를 건다.

모든 본문 생성 위저드(독후감·발표 대본·보고서·자소서·이력서·공모전 제안)에:

1. **워터마크**: 결과물 머리와 꼬리에 굵게 넣는다.
   > ⚠️ AI 초안입니다. **본인 표현으로 다시 쓰지 않으면 학교 표절 검사기에 잡힙니다.** 제출 책임은 본인.
2. **인용·출처 강제**: 인용 문장 옆에 `[출처: ...]`. 사실 주장이 출처 없이 나오면 안 된다.
3. **"내 표현으로 다시 쓰기" 버튼**: 결과 화면에서 가장 크고 눈에 띄는 1급 액션.
4. **약관**: "AI 초안 그대로 제출 시 학칙·저작권 위반 책임은 사용자". 가입 동의 + 결과물 푸터 한 줄.

만들지 않는 것: 남의 시험지 사진에서 정답 뽑아주기, 본인 자료 없이 외부 자료만으로 결과를 내는 흐름, 학교가 금지한 형태. 새 위저드는 항상 본인 자료·본인 경험을 입력으로 요구한다.

## 5. 한국 법규

- **저작권**: 업로드 강의자료는 교수 저작물이다. 학습 재사용은 옵트인으로 분리한다.
- **개인정보**: 학번·연락처 패턴은 마스킹한다. 성적·학습 결과 데이터는 민감 정보로 다룬다.
- 위에 닿는 기능은 코딩 전에 "법무 검토가 필요해 보입니다"라고 알린다.

## 6. 확인 없이 하지 않는 것

- `rm -rf`, `git push --force`, `git reset --hard`
- `main` 병합·push (현재 `main` push는 운영 자동 배포다), `vercel --prod`
- 이미 적용된 마이그레이션 파일 수정·삭제. 스키마 변경은 새 마이그레이션 파일을 만들고 적용은 사용자에게 안내한다
- 운영 DB에 직접 SQL 실행
- `.env`·키·토큰이 든 파일 커밋, 키를 로그·출력에 노출
- 사용자 데이터(업로드 자료·계정) 삭제·이전
- 모델 변경(§3)
- 사용자가 요청하지 않은 메모리·설정·선호 저장

의심되면 묻는다.

## 7. 검증 없이 "끝"이라고 하지 않는다

- 기본 검사: `npm run typecheck` · `npm run test` · `npm run check` · `npm run check:docs`. 큰 변경은 `npm run build`와 관련 Playwright까지.
- API 라우트 수정은 로컬에서 실제로 호출해 응답을 본다. 파서·AI 추출기 수정은 실제 자료로 한 번 돌려 결과를 비교한다.
- 실제 AI·운영 검사(`test:*-live`, `workflow:*`)는 비용이 들거나 운영에 닿는다. 사용자가 요청할 때만 돌리고, 임시 계정·가상 자료만 쓰고 끝나면 정리한다.
- 로컬 통과, 원격 CI, Preview, 운영 검증을 구분해서 보고한다. "빌드 통과"는 "기능 동작"이 아니다.
- 같은 우회책이 두 번 실패하면 멈추고 보고한다.

## 8. 명령어

```bash
npm run dev          # Next dev :3000
npm run build        # 프로덕션 빌드
npm run typecheck    # tsc --noEmit
npm run test         # Vitest (외부 AI 검사는 기본 생략)
npm run test:e2e     # Playwright
npm run check        # Biome lint + format
npm run check:fix    # Biome 자동 수정
npm run check:docs   # 문서 링크 검사
npm run verify:env   # .env.local 누락 검사
npm run verify:migrations  # SQL 파일과 연결 DB 이력 비교
```

순차 검증 묶음(`workflow:*`)과 실제 AI 검사는 [EXECUTION-WORKFLOW.md](docs/EXECUTION-WORKFLOW.md)를 본다.

## 9. 배포

- 프로덕션: https://arch-campus.vercel.app. `main` push는 운영, 다른 브랜치는 Preview로 자동 배포된다.
- `vercel.json`은 framework preset 고정용이라 지우지 않는다.
- 롤백은 Vercel Deployments의 "Promote to Production".

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
