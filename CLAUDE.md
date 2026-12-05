# CLAUDE.md

공통 규칙은 [AGENTS.md](AGENTS.md)에 있고 Codex와 함께 쓴다. 아래 import로 그대로 읽힌다.
이 파일에는 Claude Code에만 해당하는 설정만 둔다.

@AGENTS.md

---

## C1. 서브에이전트는 필요할 때만

서브에이전트는 매번 맥락을 처음부터 다시 읽어 토큰을 많이 쓴다. 자동으로 띄우지 않는다.

- 사용자가 요청했거나, 아래 상황에서 이득이 분명할 때만 쓴다. 쓰기 전에 한 줄로 알린다.
- 기본은 메인 대화에서 직접 처리한다. 한 작업에 두 에이전트를 동시에 띄우지 않는다.

| 상황 | 에이전트 (`.claude/agents/`) |
|---|---|
| 200줄 넘는 변경·새 라우트·새 위저드를 PR로 올리기 직전 | `code-reviewer` |
| 아주 작은 버그를 범위 밖 리팩터 없이 고칠 때 | `minimal-change-engineer` |
| Supabase 쿼리·인덱스·N+1 튜닝 | `database-optimizer` |
| 디자인 토큰·CSS 시스템 정리 | `design-ux-architect` |
| 우선순위·범위 판단 | `product-sprint-prioritizer` |

외부에서 가져온 에이전트는 [.claude/agents/_GUARDS.md](.claude/agents/_GUARDS.md)를 먼저 읽는다.

## C2. 스킬·플러그인·hook

계정에서 켠 플러그인 중 이 프로젝트에서 쓰는 것:

- **Superpowers**: 새 기능은 `brainstorming` → `writing-plans`, 디버깅은 `systematic-debugging`, 끝내기 전에는 `verification-before-completion`. 작은 수정에는 쓰지 않는다. 사용자가 "바로 해"라고 하면 건너뛴다.
- **frontend-design**: 새 화면이나 큰 화면 개편에서만 쓴다. [ARCH-CAMPUS-STYLE.md](docs/design/ARCH-CAMPUS-STYLE.md)와 DESIGN.md §10이 우선이고, 스킬의 취향이 이 기준과 부딪히면 프로젝트 기준을 따른다.
- **claude-code-setup**: hook·skill·MCP 같은 자동화 추천이 필요할 때만 쓴다.
- **Supabase**(켜져 있을 때): `supabase-postgres-best-practices`로 스키마·RLS·쿼리를 검토한다. Supabase MCP로 운영 DB를 바꾸는 작업은 AGENTS.md §6에 따라 사용자 확인 없이 하지 않는다.

`databricks`, `unreal-engine-skills-for-claude-code`는 이 프로젝트와 무관해서 `.claude/settings.json`에서 꺼뒀다.

`.claude/settings.json`의 hook:

- 편집 전 [guard-files.mjs](.claude/hooks/guard-files.mjs): 이미 커밋된 `supabase/migrations/*.sql`과 `.env*` 수정을 막는다.
- 편집 후 [format-file.mjs](.claude/hooks/format-file.mjs): 바뀐 파일을 Biome으로 포맷한다. 의존성이 없으면 건너뛴다.

스킬이 없는 환경이면 위 내용을 그냥 절차로 따른다.

## C3. 클라우드 세션에서

- 저장소의 `extraKnownMarketplaces` 플러그인은 클라우드 세션에서 설치되지 않는다. 플러그인은 claude.ai 계정에서 켠 것만 들어온다.
- `skills.sh`, `impeccable.style` 같은 외부 스킬 배포 사이트는 네트워크 정책에 막혀 있을 수 있다. 막히면 우회하지 말고 사용자 PC에서 설치하도록 안내한다.
- PC 전용 도구 설치 방법과 도입하지 않은 도구는 [docs/AGENT-SETUP.md](docs/AGENT-SETUP.md)에 있다.
- `.env.local`이 없으면 실제 AI·DB 검사는 돌릴 수 없다. 단위 테스트·타입·Biome·빌드까지만 하고, 그 사실을 보고한다.

## C4. 토큰 아끼기

- 큰 파일을 통째로 읽지 않는다. 특히 `docs/design/STYLESEED-FULL.md`(약 95KB), `docs/audit/*`, `package-lock.json`은 필요한 부분만 검색해서 읽는다.
- 상태를 확인할 때는 STATUS.md와 NEXT-STEPS.md부터 읽고, 보고서는 거기서 링크된 것만 연다.
- 실패한 테스트는 그 테스트만 다시 돌린다. 전체 스위트를 반복하지 않는다.
