# 로딩 속도·메모리 누수·불필요 코드 점검 (2026-12-10)

기준: main `8e8c5f3`. 측정은 운영과 같은 `next build` 결과물(`next start`)로 했다. 로그인 없이 보려고 측정용 복사본에서만 `/dev` 예시 화면을 열었다(저장소에는 반영하지 않음).

## 1. 쓴 도구

| 도구 | 용도 | 다시 돌리는 법 |
| --- | --- | --- |
| Next 번들 분석기(`next analyze`, Next 16.1+) | 화면별 첫 로딩 JS 크기와 원인 모듈 | `npx next analyze --output --snapshot <이름>` → `npx next analyze export --snapshot <이름>` |
| Lighthouse 13 (모바일, 느린 4G 흉내) | 로딩 점수·LCP·TBT·안 쓰는 JS | `npx lighthouse <URL> --only-categories=performance` |
| memlab + `scripts/perf/leak-check.mjs` | 같은 동작 반복 후 힙·DOM·이벤트 리스너 증가, 누수 추적 | `node scripts/perf/leak-check.mjs http://localhost:3000 calendar /tmp/leak-새폴더 10` (출력 폴더는 새로 만들어짐, 결과는 그 안의 metrics.json) → `npx memlab find-leaks --baseline s1 --target s2 --final s3` |
| knip 6 | 안 쓰는 파일·의존성·내보내기 | `npm run check:unused` (파일·의존성만), 전체 목록은 `npx knip` |

## 2. 화면별 첫 로딩 JS (gzip, 번들 분석기 기준)

| 화면 | 전 | 후 | 차이 |
| --- | ---: | ---: | ---: |
| 도구 화면 7개(발표·리포트·독후감·벼락치기 등) | 321 KB | 222~231 KB | −90~100 KB |
| `/dashboard/tools/assignment` | 321 KB | 251 KB | −70 KB |
| 자료 보기 `/dashboard/study/[course]/[material]` | 307 KB | 239 KB | −68 KB |
| 문제 풀이 `/dashboard/quiz/[quizId]` | 292 KB | 224 KB | −68 KB |
| 일정 `/dashboard/calendar` | 277 KB | 209 KB | −68 KB |
| 홈 `/dashboard` | 252 KB | 185 KB | −68 KB |
| 그 밖의 대시보드 화면 전부 | | | 약 −67 KB |
| `/dashboard/settings/security` | 235 KB | 235 KB | 0 (Supabase 직접 사용) |
| 랜딩·로그인·약관 | | | 변화 없음 |

원인과 수정:

1. **Supabase 브라우저 클라이언트(약 67 KB)가 모든 대시보드 화면 첫 로딩에 들어 있었다.** 쓰는 곳은 작업 알림 칸(`use-active-jobs`)과 작업 진행 표시(`use-job`)의 실시간 구독뿐이다. 두 훅에서 화면이 뜬 뒤 불러오도록 바꿨다. 불러오기 전 몇백 ms는 기존 폴링이 받친다. 불러오기에 실패해도(오프라인, 새 배포 직후) 폴링으로 계속 갱신된다.
2. **도구 화면마다 모든 위저드의 결과 카드와 스키마(zod)가 함께 실렸다.** 원인은 대화 화면(`assignment-chat/workspace.tsx`)이 저장된 결과 보기(`SavedWizardResult`)와 과제 작업 공간(`AssignmentWorkspace`)을 바로 불러온 것이다. 둘 다 학생이 저장된 작업을 열거나 작업 공간으로 넘길 때만 보이므로, 그때 불러오도록 바꿨다.

## 3. Lighthouse (모바일, 3회 중앙값)

| 화면 | 점수 | LCP | TBT | 받은 JS (KB) | 안 쓰는 JS (KB) |
| --- | --- | --- | --- | --- | --- |
| `/` | 100 → 99 | 1.2 → 1.2s | 73 → 101ms | 165 → 165 | 27 → 27 |
| `/login` | 99 → 98 | 1.2 → 1.2s | 130 → 167ms | 222 → 222 | 89 → 89 |
| `/terms` | 99 → 98 | 1.2 → 1.2s | 111 → 158ms | 170 → 170 | 30 → 30 |
| 홈 예시(`today-filled`) | 99 → 99 | 1.2 → 1.2s | 115 → 104ms | 485 → 383 | 200 → 115 |
| 일정 주간 예시 | 79 → 80 | 5.3 → 4.7s | 131 → 164ms | 485 → 383 | 222 → 137 |
| 도구 목록 예시 | 99 → 99 | 1.2 → 1.2s | 72 → 72ms | 485 → 383 | 210 → 124 |
| 도구 대화 예시 | 98 → 99 | 1.2 → 1.2s | 146 → 122ms | 485 → 383 | 224 → 142 |
| 공부 예시 | 100 → 96 | 1.2 → 1.2s | 74 → 224ms | 239 → 240 | 76 → 76 |

- 공개 화면은 코드가 바뀌지 않았다. TBT 차이는 같은 컨테이너에서 서버 두 개를 띄워 잰 측정 흔들림이다. 점수는 원래 98~100점이다.
- 일정 주간 예시의 LCP 5초는 예시 환경에서 일정 API가 실패해 늦게 뜨는 "로그인이 필요해요" 문구 때문이다. 운영 로그인 화면에서 다시 재야 한다.
- 예시 화면의 JS 485 KB는 예시 페이지가 모든 화면을 한꺼번에 불러오기 때문이다. 실제 화면 크기는 2절 표를 본다.

## 4. 메모리 누수

반복 동작 뒤 GC를 강제로 돌리고 힙·DOM 노드·이벤트 리스너를 쟀다. memlab으로 분리된 DOM과 해제되지 않은 React 객체를 찾았다.

| 시나리오 | 반복 | DOM 노드 증가 | 리스너 증가 | 힙 | memlab |
| --- | --- | --- | --- | --- | --- |
| 일정: 주 이동 3번, 일·주·월·년·목록 전환, 일정 추가 창 열고 닫기 | 30 | 0 | 0 | 5.8 → 6.9 MB에서 멈춤 | 0건 |
| 검색(Ctrl+K)·계정 메뉴 열고 닫기 | 10 | 0 | 0 | +0.4 MB, 멈춤 | 0건 |
| 도구 대화: 질문하기·새 채팅(새로고침 없이 같은 화면) | 10 | 0 | 0 | +0.4 MB, 멈춤 | 0건 |
| 공부: 필터 5개, 자료 메뉴 | 10 | 0 | 0 | +0.4 MB, 멈춤 | 0건 |
| 홈을 1분 30초 켜 두기(시계 타이머) | 6×15초 | 0 | 0 | +0.01 MB | - |

일정에서 늘어난 힙을 종류별로 나눠 보면 브라우저가 만든 것뿐이다. 컴파일된 코드 1.1 MB, 글꼴 데이터, 성능 기록 항목이 대부분이고, 앱 객체가 쌓이는 것은 없었다. 코드에서도 타이머·이벤트·Realtime 채널·Blob URL 해제를 확인했고 빠진 곳은 없었다.

## 5. 불필요 코드 (knip)

- 어디서도 쓰지 않는 파일 12개(1,794줄)를 지웠다: `now-banner`, `phone-today`, `spine-card`, `today-summary`, `summary-style-picker`, `page-shell`, `placeholder`, `wizard-history-sidebar`, `use-reveal`, `data/wizard-history`, `services/exam-solve`, `ssrf-guard`. 그중 `exam-solve`는 CLAUDE.md §4가 금지한 "시험 답 풀어주기" 서비스의 남은 코드다.
- knip이 "안 쓰는 의존성"으로 잡은 `file-type`은 officeparser가 실행 중에 불러와서 꼭 필요하다(next.config.ts 주석 참고). `tailwindcss`도 CSS에서 쓴다. 둘 다 knip 설정에서 제외했다.
- 안 쓰는 내보내기 41개와 타입 24개는 그대로 뒀다. 빌드가 이미 빼고 있어 속도 이득이 없다. 정리하려면 `npx knip`으로 목록을 보고 따로 작업한다.

## 6. 남은 제안 (이번에 고치지 않음)

- 작업 알림 칸이 작업이 없어도 6초마다 `/api/jobs/active`를 부른다. Realtime이 연결된 동안에는 간격을 20~30초로 늘리면 서버 호출이 크게 준다.
- 로그인·회원가입 화면도 Supabase 67 KB를 첫 로딩에 싣는다. 버튼을 누를 때(또는 화면이 쉰 뒤) 불러오면 약 30% 줄일 수 있다. 다만 로그인 버튼 반응이 약간 늦어질 수 있어 따로 결정한다.
- CSS는 대시보드 공통 묶음에 다른 화면의 CSS 모듈(시험·과목·공부)이 섞여 약 17 KB 더 실린다(Turbopack CSS 묶음 방식).
