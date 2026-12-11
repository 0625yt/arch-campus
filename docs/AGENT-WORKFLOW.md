# 에이전트 작업 방식

> CLAUDE.md에서 옮긴 상세 규칙이다. 요청마다 읽히는 CLAUDE.md를 짧게 유지하려고 분리했다(2026-12-07). 필요한 절만 찾아 읽는다.

## A. 스택 세부 (원래 CLAUDE.md §1)

- **Next.js 16.5.0 + React 19.3.1 (App Router)** — breaking change 큼. 라우팅·서버 컴포넌트·캐싱 코드 작성 전에 `node_modules/next/dist/docs/` 먼저 읽는다.
- **Tailwind CSS 4.3.5** (`@tailwindcss/postcss`) — Pretendard는 `src/app/fonts/pretendard/`에 자체 호스팅하고 `layout.tsx`에서 불러온다(외부 CDN 없음). 전역 기본값은 `@layer base` 안에 둔다: 레이어 밖 규칙은 모든 유틸리티를 이긴다.
- **AI SDK** — Vercel AI SDK 6.0.343와 Anthropic·Google 어댑터로 공급자를 직접 호출한다. 각 공급자의 서버 키를 해당 경로에서 사용한다. 시험 공지 분석은 [전용 Markdown](../src/prompts/exam-instructions.md)을 읽는다. 전체 프롬프트 경계와 실행 방법은 [프롬프트 운영](PROMPTS.md)을 따른다.
- **모델 라우팅** — src/lib/claude.ts의 TOOL_MODEL과 resolveModel()이 기본값과 환경변수 우선순위를 정한다. 요약·문제 생성은 Haiku 5.5가 기본이고, 시험 공지 분석은 EXAM_EXTRACT 경로를 함께 사용한다. [현행 모델·환경 설정](AI-MODELS.md)과 [토큰·비용 상한](AI-OPERATIONS.md)을 확인한다.
  - 모델을 추가할 때 허용 목록, 공급자 분류, 요청 옵션, 단가·실측 평가를 함께 갱신한다. 공급자별 캐시 계량은 [src/lib/claude.ts](../src/lib/claude.ts)의 기존 경로를 사용한다.
  - 로컬 잠금 파일과 CI 기준 버전은 [기술 도구 점검](TOOLCHAIN.md)을 따른다.
- **Supabase** (Auth + Postgres + Storage + Realtime). RLS 켜둠, 어드민 작업은 service-role로 우회 + userId를 세션과 재검증. (pgvector 미사용 — RAG는 풀텍스트 기반. 단 quiz **의미 dedup**은 `gemini-embedding-001` 임베딩을 런타임에서 코사인 비교만 하고 저장 안 함 — [semantic-dedup.ts](../src/lib/services/semantic-dedup.ts).)
- **Remotion 사용 X** — 이전 프로젝트와 혼동 주의. 영상 생성 없음.
- **언어**: UI·콘텐츠·프롬프트 한국어. 변수명·함수명·주석 영어.
- **반응형 1급**: Mobile (<640) · iPad (768~1024) · Desktop (≥1280) **동등 지원**. 상세 [DESIGN.md §13](design/DESIGN.md#13-반응형-전략--1급-시민).

## B. 에이전트 자동 라우팅 (원래 CLAUDE.md §8)

작업을 받으면 아래 표를 보고 **자동으로** 해당 에이전트(`Agent` 툴 + `subagent_type`) 호출. 사용자가 명시 안 해도 메인 컨텍스트가 알아서 위임. 호출 전 한 줄로 "이 작업은 X 에이전트에 맡길게요" 알리고 진행.

| 작업 신호 | 에이전트 | 이유 |
|---|---|---|
| 작은 버그 수정·1~2 파일 변경·"이 줄만 고쳐줘" | `minimal-change-engineer` | 폭주 리팩터 방지. 우리 §6·7과 결 일치 |
| Supabase 쿼리 느림·인덱스·N+1·timetable/events 조회 튜닝 | `database-optimizer` | Postgres·Supabase 전문. 학생 늘면 필수 |
| UI 톤 다듬기·CSS 시스템·디자인 토큰·DESIGN.md 보완 | `design-ux-architect` | 디자인 일관성. DESIGN.md §1~13과 같이 작동 |
| "다음에 뭐 할까"·우선순위·MVP 범위 결정·PRODUCT.md 보완 | `product-sprint-prioritizer` | 적자 통제 + Phase 1/2/3 판단 |
| 큰 변경(>200줄·새 라우트·새 위저드) 끝난 후 PR 직전 | `code-reviewer` | 우리 가드 두툼하게 박힌 기존 에이전트 |
| 코드베이스 광범위 탐색·"X가 어디 있어"·여러 파일 검색 | `Explore` (built-in) | 메인 컨텍스트 보호 |
| 큰 작업의 구현 전략·아키텍처 결정 | `Plan` (built-in) | 200줄+ 또는 새 시스템 |

**중복·충돌 방지:**
- 한 작업에 두 에이전트 동시 호출 X. 자연스러운 순서: `Plan` → 구현 → `code-reviewer`
- 사용자가 "그냥 너가 해" 하면 위 라우팅 무시하고 메인 컨텍스트가 직접 처리
- 발췌 에이전트(agency-agents 출신)는 [.claude/agents/_GUARDS.md](../.claude/agents/_GUARDS.md) 머리에 박힘 — 모델 라우팅·치팅 라인·MVP 범위 다 알고 있음

**superpowers skill (자동 발동):**
- `brainstorming` — 새 기능 요청 시 spec 먼저 (우리 §0과 일치)
- `verification-before-completion` — 끝 선언 전 검증 (§7 강화)
- `systematic-debugging` — "왜 안 돼" 류 시 가설→증명 절차
- 이 셋은 자동 발동되며 우리 가드와 결이 같아 끄지 않음. 거슬리면 사용자가 "건너뛰고 바로" 한마디로 무시

> 토큰 규칙(CLAUDE.md §11)이 우선한다. 파일 한두 개 찾기 같은 작은 검색은 서브에이전트에 맡기지 않고 직접 한다. 서브에이전트는 시작할 때마다 고정 컨텍스트를 다시 읽어서, 작은 일에는 오히려 비싸다.

## C. 작업 시작 전 체크리스트 (원래 CLAUDE.md §9)

새 task마다 통과:

- [ ] [docs/PRODUCT.md](PRODUCT.md) §2 MVP 범위 안인가? — NO면 사용자 확인
- [ ] 새 도구라면 [docs/ARCHITECTURE.md §2 4-Layer](ARCHITECTURE.md#2-4-layer-패턴--새-도구-추가-시-그대로-복제) 모두 손댈 준비됐나?
- [ ] DB 스키마 변경 있다면 마이그레이션 SQL 파일도 만들고 사용자에게 실행 안내?
- [ ] 새 라우트에서 `getAdminSupabase()` 쓰면 [ARCHITECTURE.md §4-1](ARCHITECTURE.md#4-1-service-role-사용-체크리스트-신규-라우트마다) 4개 가드 다 박혔나? (RLS 우회 → 가드 빠지면 데이터 노출)
- [ ] AI 호출이면 모델 라우팅(CLAUDE.md §1) 맞나? Sonnet 남발 X
- [ ] 위저드라면 "치팅 도구"로 안 보이나? (§4)
- [ ] 끝나고 `npm run dev` 골든패스 돌릴 건가? (CONVENTIONS.md)
- [ ] UI 작업이면 [디자인 검증 워크플로](ARCHITECTURE.md#10-디자인-검증-워크플로-ui-작업-끝낼-때마다) 거칠 건가?
- [ ] 큰 변경(>200줄, 새 라우트, 새 위저드)이면 끝난 후 `code-reviewer` 서브에이전트 호출할 건가?
- [ ] 외부 영향 작업(배포·API·파서)이면 §7 (검증 없이 끝 X) 통과했나?

흐려지면 멈추고 묻는다.

## D. Codex 역할 분담 (원래 CLAUDE.md §10)

Mac의 Claude Code에는 Codex 플러그인(`codex@openai-codex`)과 `codex-dispatch` 스킬이 있다. 사용자가 따로 말하지 않아도 아래 기준대로 Claude가 알아서 나눠 쓴다. 호출 방법은 `codex-dispatch` 스킬을 따른다.

**Codex를 쓸 수 있는지 먼저 확인:** `codex-dispatch` 스킬이나 `/codex:*` 명령이 목록에 없거나 호출이 실패하면(클라우드 세션 등) **조용히 건너뛰고** 기존 방식(§8 `code-reviewer` 에이전트)으로 진행한다. 설치·로그인을 요구하며 멈추지 않는다. 건너뛰었다면 최종 보고에 한 줄만 남긴다.

| 작업 | 담당 | 비고 |
|---|---|---|
| 큰 변경(>200줄·새 라우트·새 위저드·마이그레이션·RLS) 끝난 뒤 | Codex 리뷰 → Claude가 지적 검토 후 반영 | 교차 검증 목적. `code-reviewer`는 Codex 불가 시 대체 |
| 단순 반복 작업(파일 다수 일괄 치환·보일러플레이트·테스트 뼈대·타입 정리) | Codex에 위임 | 범위와 완료 조건을 명확히 적어 넘김 |
| 원인 불명 버그에서 같은 시도가 두 번 실패 | Codex에 두 번째 의견 요청 | §7과 함께 적용. 세 번째 시도 전에 보고 |
| 설계·아키텍처 판단, 제품 방향, 디자인 톤, AI 윤리 가드(§4) | Claude 직접 | Codex에 넘기지 않음 |
| 사용자와의 대화·최종 보고·PR 작성 | Claude 직접 | |

**지켜야 할 것:**
- Codex 결과는 그대로 믿지 않는다. 반영 전에 Claude가 diff와 지적 사항을 직접 확인한다.
- 위임할 때 CLAUDE.md §6(확인 없이 하지 마라)을 함께 전달한다. 푸시·배포·DB 변경·모델 변경은 Codex가 하지 못하게 한다.
- 작은 수정(1~2 파일, 50줄 미만)에는 Codex 리뷰를 돌리지 않는다. 한도 낭비.
- 같은 변경에 Codex 리뷰는 최대 2회. 그 뒤엔 남은 지적을 사용자에게 보고한다.
- 2026-12-09 사용자 결정: 앞으로의 작업은 Claude가 코딩하고 적대적 리뷰(`/codex:adversarial-review`)를 2회 거친다. Codex 모델은 중요한 작업에 6.2 sol high, 작은 작업에 light를 쓴다. Codex를 못 쓰는 클라우드 세션은 `code-reviewer` 에이전트로 대신한다.
- 서브에이전트 모델: 파일 탐색·검색·단순 조회는 haiku, 구현·리뷰·조사 정리는 sonnet, 설계와 어려운 판단은 opus. 지시문은 영어로 쓴다(CLAUDE.md §11).
- `.env`·키·사용자 데이터는 Codex 프롬프트에 넣지 않는다.

**서브에이전트 모델 (세부 작업도 성격에 맞게):** 단순 조회·탐색·검색("X가 어디 있어", 파일 훑기)은 가벼운 모델(haiku)의 서브에이전트(`Explore` 등)에 맡긴다. 리뷰·구현·DB 튜닝·우선순위는 sonnet, 디자인 시스템·아키텍처 설계는 opus. `.claude/agents/*.md`의 `model:`이 기본값이고, 메인 대화 모델은 그대로 둔다. 한도를 아끼기 위해 가벼운 일에 opus를 쓰지 않는다.

## E. 개발 에이전트에 주는 프롬프트

복합 작업이나 모호한 요청은 [요청 다듬기 스킬](../.agents/skills/refine-request/SKILL.md)로 정리하고 실행한다. 명확한 질문이나 작은 수정은 바로 처리한다. 프롬프트만 받고 싶으면 아래 명령을 쓰거나 "요청 다듬어줘"라고 말한다.

### Codex

`$refine-request 시간표 테스트가 CI에서 깨져. 원인 찾아서 고쳐줘.`

목표, 근거, 제약, 검증이 들어간 Markdown 요청문을 반환한다. 별도로 콘솔에서 초안을 만들 때는 [OpenAI Playground](https://platform.openai.com/playground)의 **Generate**를 쓸 수 있다. [OpenAI 작성 가이드](https://developers.openai.com/api/docs/guides/prompt-generation)를 참고한다. [기존 대시보드 Prompt Optimizer](https://developers.openai.com/api/docs/guides/prompt-optimizer)는 2026-11-30 종료됐다.

### Claude Code

`/refine-request 시간표 테스트가 CI에서 깨져. 원인 찾아서 고쳐줘.`

같은 내용을 Claude가 읽기 쉽게 XML 태그로 나눠 반환한다. 별도로 콘솔에서 초안을 만들 때는 [Claude Console](https://console.anthropic.com/)의 **Generate a prompt**, 기존 초안에는 [Prompt Improver](https://claude.com/resources/articles/prompt-improver)를 쓸 수 있다. [Claude 프롬프트 작성 가이드](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices)를 참고한다.

다듬은 요청을 바로 실행하려면 "다듬고 실행해줘"를 덧붙인다. 콘솔에는 키·학생 데이터·비공개 로그를 제외한 작업 설명이나 합성 예시만 입력한다.
