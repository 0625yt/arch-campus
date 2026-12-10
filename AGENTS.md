<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Claude·Codex 역할 분담

Codex에서 작업할 때도 같은 기준이다. 자세한 표는 [AGENT-WORKFLOW D절](docs/AGENT-WORKFLOW.md#d-codex-역할-분담-원래-claudemd-10). 요약: 큰 변경은 상대 도구로 교차 리뷰하고, 단순 반복은 Codex, 설계·제품·디자인 판단은 Claude가 맡는다. 상대 도구를 쓸 수 없으면 건너뛰고 진행한다.

단순 조회·탐색은 가벼운 모델의 서브에이전트에 맡기고, 구현·리뷰는 중간 모델, 설계는 가장 강한 모델을 쓴다. 에이전트별 모델은 `.claude/agents/*.md`의 `model:`에 있다.

## 토큰 절약

[CLAUDE.md §11](CLAUDE.md)을 Codex에서도 따른다: 서브에이전트 지시문은 영어로, 작은 검색은 직접, 테스트는 dot 리포터로, 큰 파일은 필요한 부분만, 작업이 바뀌면 새 세션, MCP는 쓰는 것만 켠다.

## 작업 요청 정리

Codex는 복합 작업이나 모호한 요청을 받으면 실행 전에 [Codex의 프롬프트 작성 방식](docs/AGENT-WORKFLOW.md#codex)으로 작업 범위와 완료 조건을 정리한다.
