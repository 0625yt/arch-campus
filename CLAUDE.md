# CLAUDE.md

이 파일은 요청마다 읽힌다. 짧게 유지하고 상세는 링크로 넘긴다. 상세 규칙(스택 세부·에이전트 라우팅·작업 전 체크리스트·Codex 분담)은 [docs/AGENT-WORKFLOW.md](docs/AGENT-WORKFLOW.md)에 있다.

- 현재 상태 → [docs/STATUS.md](docs/STATUS.md) · 구조 → [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · 컨벤션 → [docs/CONVENTIONS.md](docs/CONVENTIONS.md)
- 제품 범위 → [docs/PRODUCT.md](docs/PRODUCT.md) · 시장·로드맵 → [docs/research/2026-12-10-market-research.md](docs/research/2026-12-10-market-research.md) · 디자인 → [docs/design/DESIGN.md](docs/design/DESIGN.md) (§10 절대 금지 패턴)
- 모델 라우팅의 단일 출처는 `getModelIdFor()`/`resolveModel()`이다. 문서의 과거 모델·버전·가격은 lockfile과 공식 자료로 재확인한다.

## 0. 방향성 가드

새 기능 요청은 [PRODUCT.md](docs/PRODUCT.md) §2(MVP 범위)부터 본다. §2-2 명시적 제외(자격증·팀플·취업·HWP 등)면 코딩하지 말고 "Phase 2/3 범위인데 지금 추가할까요?"라고 묻는다. 방향이 흐리면 멈추고 묻는다.

## 1. 스택 & 모델 라우팅

- Next.js 16 App Router + React 19: 라우팅·서버 컴포넌트·캐싱 코드 전에 `node_modules/next/dist/docs/`를 읽는다.
- Tailwind 4, Supabase(RLS 켬, service-role은 userId를 세션과 재검증), Vercel AI SDK(Anthropic·Google).
- 모델 라우팅은 `src/lib/claude.ts`. 모델을 바꾸기 전에 비용 영향을 보고한다. 기준: [AI-MODELS.md](docs/AI-MODELS.md), [AI-OPERATIONS.md](docs/AI-OPERATIONS.md).
- UI·콘텐츠·프롬프트는 한국어, 코드 식별자·주석은 영어. 모바일·iPad·데스크톱 동등 지원.
- Remotion 없음.

## 2. 명령어

`npm run dev` · `build` · `typecheck` · `check`(Biome) · `check:fix` · `test`(Vitest) · `test:e2e` · `check:docs` · `verify:env` · `verify:migrations`

로그인 없이 화면 확인: `/dev/campus-preview`, `/dev/campus-preview?view=calendar&scale=week|month`. UI 검증은 [ARCHITECTURE.md §10](docs/ARCHITECTURE.md#10-디자인-검증-워크플로-ui-작업-끝낼-때마다).

## 3. 배포

https://archcampus.kr. `main` push는 운영, 다른 브랜치는 preview. `vercel --prod`는 사용자가 요청할 때만. `vercel.json`은 지우지 않는다. 롤백은 Vercel 대시보드의 Promote to Production.

## 4. AI 윤리·치팅 라인 (제품의 사활)

학습 보조이지 대신 써주는 AI가 아니다. 본문 생성 위저드(독후감·발표대본·보고서·자소서·이력서·공모전)는 초안을 허용하되 4중 가드를 모두 넣는다.

1. 워터마크를 결과물 머리와 꼬리에 굵게: "⚠️ AI 초안입니다. **본인 표현으로 다시 쓰지 않으면 AI 탐지·표절 검사에서 의심받을 수 있고, 학교 규정상 부정행위가 될 수 있습니다.** AI 사용 여부는 학교 규정대로 밝히세요. 제출 책임은 본인." (검출을 장담하지 않는다. 2026-12-11 사용자 결정, 법무 검토 남음)
2. 인용 문장 옆에 `[출처: ...]`. 출처 없는 사실 주장 금지.
3. "내 표현으로 다시 쓰기" 버튼을 가장 크게, 1급 액션으로.
4. 약관 명시: AI 초안 그대로 제출 시 책임은 사용자. 가입 동의 + 결과물 푸터.

만들지 않는 것: 시험 답 풀어주기(기출 사진 → 정답), 정답 직접 출력, 학교가 금지한 형태. 새 위저드는 본인 자료·경험을 입력으로 꼭 요구한다.

## 5. 컴플라이언스

업로드 자료는 교수 저작물(학습 재사용 옵트인 분리), 학번·연락처 자동 마스킹, 신고 시 24시간 내 게시 중단. 저작권·개인정보·AI 활용에 닿는 기능은 코딩 전에 "법무 검토 필요해 보입니다"라고 알린다.

## 6. 확인 없이 하지 마라

`rm -rf`, `git push --force`, `git reset --hard` · 적용된 마이그레이션 수정·삭제 · `.env`·키 커밋 · Supabase에서 직접 SQL 실행 · `vercel --prod` · 사용자 데이터 삭제·이전 · 모델 변경(비용 보고 먼저) · 요청 없는 메모리·설정 저장

## 7. 검증 없이 "끝" 선언 X

API 수정은 엔드포인트를 직접 호출해 보고, 배포 후에는 운영 URL을 열어 보고, AI 파서는 실제 자료로 돌려 본다. 같은 우회가 두 번 실패하면 멈추고 보고한다. 빌드 통과는 기능 동작이 아니다.

## 8~10. 에이전트·체크리스트·Codex

[docs/AGENT-WORKFLOW.md](docs/AGENT-WORKFLOW.md) B~D절. 큰 변경(200줄 이상, 새 라우트, 새 위저드) 뒤에는 Codex 리뷰, 쓸 수 없으면 `code-reviewer`.

복합 작업이나 모호한 요청은 실행 전에 [Claude Code의 프롬프트 작성 방식](docs/AGENT-WORKFLOW.md#claude-code)으로 작업 범위와 완료 조건을 정리한다.

## 11. 토큰 절약 (2026-12-07 사용자 결정)

- **서브에이전트 지시문은 영어로 쓴다.** 같은 지시문이 한국어는 약 2.3배, 중국어는 약 1.5배 토큰을 쓴다. 사용자에게 보이는 답은 한국어.
- **작은 검색은 직접 한다.** 서브에이전트는 시작할 때 고정 컨텍스트를 다시 읽어서, 파일 한두 개 찾기에는 오히려 비싸다. 넓은 탐색에만 쓴다.
- **테스트는 `npm run test -- --reporter=dot`으로 돌린다.** 실패한 테스트만 다시 돌린다. verbose 출력은 dot보다 수십 배 크다.
- **큰 파일은 필요한 부분만 읽는다.** 먼저 Grep으로 위치를 찾고 offset·limit으로 읽는다(예: `src/lib/claude.ts`는 1천 줄이 넘는다).
- **작업이 바뀌면 새 세션으로 시작한다.** 앞 작업의 파일·로그가 다음 요청마다 다시 읽힌다. 이어갈 내용은 짧게 정리해 넘긴다.
- **MCP·스킬·플러그인·커넥터는 쓰는 것만 켠다.** 필요할 때 Claude가 켜고 다 쓰면 끈다(2026-12-10 사용자 결정, 사용자에게 맡기지 않음). 작업을 시작할 때 `claude mcp list`로 확인하고, 로그인이 안 됐거나 연결에 실패하거나 이번 작업에 안 쓰는 서버는 끈다(MCP 서버만 요청마다 약 4.8k 토큰). 필요해지면 다시 켠다.
- claude-mem, graphify, ponytail은 쓰지 않는다(ponytail은 훅과 매 턴 주입 규칙 때문에 오히려 토큰이 늘 수 있다). headroom은 효과가 작으니 기대하지 않는다.
- 근거: Mac 실측에서 요청마다 고정 컨텍스트가 약 35k 토큰이었다(저장소 약 9.8k, MCP 약 4.8k).
