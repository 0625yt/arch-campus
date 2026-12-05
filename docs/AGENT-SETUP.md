# AI 코딩 도구 셋업 — 2026-12-05

Claude Code와 Codex를 같이 쓰기 위한 설정 기록이다. 규칙은 [AGENTS.md](../AGENTS.md)(공통)와 [CLAUDE.md](../CLAUDE.md)(Claude 전용)에 있다.

## 규칙 파일 구조

- `AGENTS.md`: Codex가 읽는 파일이자 공통 규칙의 단일 출처.
- `CLAUDE.md`: `@AGENTS.md`로 공통 규칙을 불러오고 Claude 전용 내용(서브에이전트·스킬·토큰 습관)만 추가한다.
- 구현 상태·모델·버전은 규칙 파일에 적지 않고 STATUS.md, AI-MODELS.md, `package.json`을 본다. 그래서 기능이 바뀌어도 규칙 파일은 거의 고칠 필요가 없다.

## claude.ai 계정에서 켜는 플러그인

클라우드 세션(웹·모바일·프로젝트 스레드)에는 계정에서 켠 플러그인만 들어온다.

| 플러그인 | 출처 | 상태 | 쓰는 곳 |
|---|---|---|---|
| Superpowers | obra (Anthropic 디렉터리 파트너) | 사용 | 기획 → 계획 → 디버깅 → 완료 전 검증 절차 |
| frontend-design | Anthropic | 사용 | 새 화면·큰 개편의 디자인 방향. 프로젝트 디자인 문서가 우선 |
| claude-code-setup | Anthropic | 사용 | 저장소에 맞는 hook·skill·MCP 추천 |
| supabase | Supabase 공식 | 권장, 아직 꺼짐 | Postgres·RLS 모범 사례 스킬, Supabase MCP |
| databricks, unreal-engine-skills-for-claude-code | — | 프로젝트에서 끔 | 이 프로젝트와 무관. `.claude/settings.json`의 `enabledPlugins`에서 `false` |

예전 로컬 설정의 `superpowers@superpowers-dev`는 계정 플러그인 Superpowers와 같은 것이라 프로젝트 설정에서 뺐다.

## hook (`.claude/settings.json`)

| hook | 하는 일 |
|---|---|
| PreToolUse → `.claude/hooks/guard-files.mjs` | 커밋된 마이그레이션·`.env*` 편집 차단 (AGENTS.md §6을 강제) |
| PostToolUse → `.claude/hooks/format-file.mjs` | 편집한 파일을 Biome으로 포맷. `node_modules`가 없으면 건너뜀 |

## 내 PC에서만 설치하는 도구 (선택)

아래는 클라우드 세션의 네트워크 정책에 막히거나 로컬 로그인이 필요해서 PC에서 설치한다.

| 도구 | 용도 | 설치 |
|---|---|---|
| find-skills (vercel-labs/skills) | 필요한 스킬 검색·설치 | `npx skills add vercel-labs/skills --skill find-skills -g` |
| Codex plugin for Claude Code (OpenAI 공식) | Claude Code 안에서 Codex로 리뷰·작업 위임 | Claude Code에서 `/plugin marketplace add openai/codex-plugin-cc` → `/plugin install codex@openai-codex` → `/codex:setup` (Codex CLI 로그인 필요) |
| Impeccable (pbakaus) | 화면의 AI 티 검사·다듬기 | 저장소 루트에서 `npx impeccable install` 후 생성된 스킬 파일을 검토하고 커밋하면 클라우드 세션에서도 쓸 수 있다. 실행 후 `/impeccable init`이 PRODUCT.md·DESIGN.md를 새로 쓰려 하면 기존 문서를 덮어쓰지 않게 주의 |
| Headroom | Claude Code 요청 문맥 압축(로컬 프록시) | 토큰 사용량이 문제가 될 때만 검토 |

Codex 플러그인의 review gate(Stop hook)는 응답마다 Codex 리뷰를 돌려 사용량을 빠르게 쓴다. 켜지 않는 것을 권한다.

## 도입하지 않은 것

- claude-mem·Elephant Goldfish 류 기억 플러그인: 프로젝트 메모리와 STATUS.md가 같은 역할을 한다.
- Ponytail: `minimal-change-engineer` 에이전트와 역할이 겹친다.
- Hallmark: 랜딩 페이지 제작 중심이라 앱 화면 위주인 이 프로젝트에는 Impeccable이 더 맞다.
- Graphify·Agent Reach·Agent Desktop·Scrapling·T3 Code·OpenMausBot·Game Studios 등: 현재 작업에 필요하지 않다.
