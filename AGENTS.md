<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Claude·Codex 역할 분담

Codex에서 작업할 때도 같은 기준이다. 자세한 표는 [CLAUDE.md §10](CLAUDE.md). 요약: 큰 변경은 상대 도구로 교차 리뷰하고, 단순 반복은 Codex, 설계·제품·디자인 판단은 Claude가 맡는다. 상대 도구를 쓸 수 없으면 건너뛰고 진행한다.

단순 조회·탐색은 가벼운 모델의 서브에이전트에 맡기고, 구현·리뷰는 중간 모델, 설계는 가장 강한 모델을 쓴다. 에이전트별 모델은 `.claude/agents/*.md`의 `model:`에 있다.
