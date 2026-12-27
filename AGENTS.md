<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## 작업 전에 먼저 읽을 것

Codex도 작업을 시작하기 전에 [CLAUDE.md](CLAUDE.md)와 [docs/STATUS.md](docs/STATUS.md)를 읽는다. CLAUDE.md의 §4 AI 윤리·치팅 라인, §5 컴플라이언스, §6 확인 없이 하지 마라(`vercel --prod`, 적용된 마이그레이션 수정, 운영 DB 직접 SQL 등), §7 검증 없이 끝 선언 금지는 Claude와 Codex 모두에게 같다. STATUS.md는 지금 구현된 것과 아닌 것의 기준이다. 사용자가 매번 설명하지 않아도 되게 하는 장치이며, 규칙을 바꿀 때는 CLAUDE.md 한 곳만 고친다.

## Claude·Codex 역할 분담

Codex에서 작업할 때도 같은 기준이다. 자세한 표는 [CLAUDE.md §10](CLAUDE.md). 요약: 큰 변경은 상대 도구로 교차 리뷰하고, 단순 반복은 Codex, 설계·제품·디자인 판단은 Claude가 맡는다. 상대 도구를 쓸 수 없으면 건너뛰고 진행한다.

단순 조회·탐색은 가벼운 모델의 서브에이전트에 맡기고, 구현·리뷰는 중간 모델, 설계는 가장 강한 모델을 쓴다. 에이전트별 모델은 `.claude/agents/*.md`의 `model:`에 있다.

## 토큰 절약

[CLAUDE.md §11](CLAUDE.md)을 Codex에서도 따른다: 서브에이전트 지시문은 영어로, 작은 검색은 직접, 테스트는 dot 리포터로, 큰 파일은 필요한 부분만, 작업이 바뀌면 새 세션, MCP는 쓰는 것만 켠다.

## 작업 요청 정리

Codex는 복합 작업이나 모호한 요청을 받으면 실행 전에 [Codex의 프롬프트 작성 방식](docs/AGENT-WORKFLOW.md#codex)으로 작업 범위와 완료 조건을 정리한다.
