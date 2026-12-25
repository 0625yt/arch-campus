# arch-campus

한국 대학생을 위한 과목별 자료 학습·시간표·일정 관리 서비스.

강의자료 업로드 → 요약·자료 질문 → 연습 문제 → 채점·오답 복습을 연결한다. 학기별 시간표와 수강 과목의 학점·등급·누적 평점을 한곳에서 관리한다.

- [운영 사이트](https://archcampus.kr)
- [2026-12-05 변경·삭제·운영 점검](docs/audit/2026-12-05-workspace-refresh.md) · [파일별 변경 목록](docs/audit/2026-12-05-change-inventory.md)
- [시험 준비실·오늘의 공부](docs/STUDY-PLANS.md): 시험 범위·하루 시간·완료/미룸·집중 타이머 연결
- [2026-10-07 서비스 점검](docs/audit/2026-10-07-service-gaps.md): 일정 알림 구현·보안 패치·남은 우선순위
- [기능 현황](docs/STATUS.md): 구현·부분 구현·미구현 구분
- [2026-09-22 보완 보고서](docs/audit/2026-09-22-hardening.md): 테스트 근거·제약·수정 사항
- [2026-09-25 학기·성적 보고서](docs/audit/2026-09-25-semester-gradebook.md): 학기 시간표·학점·평점 구현과 운영 DB 검증
- [2026-10-01 학습·백업 검증](docs/audit/2026-10-01-learning-recovery.md): 모바일 회고 저장·1,005개 일정 내보내기·관리자 접근 차단
- [2026-10-01 프롬프트 품질 검증](docs/audit/2026-10-01-prompt-quality.md): 가상 문항 정확성·비용 비교와 출처·일정 보완
- [프롬프트 운영](docs/PROMPTS.md) · [기술 도구와 라이브러리 점검](docs/TOOLCHAIN.md)
- [다음 작업](docs/NEXT-STEPS.md), [실제 구조](docs/ARCHITECTURE.md), [제품 로드맵](docs/PRODUCT.md)

## 현재 제공하는 기능

| 영역 | 구현 내용 |
|---|---|
| 내 캠퍼스 | 학기 선택, 주간/오늘/목록 시간표, 강의실·교수·수업 시간, 과목 수정, 우선순위·예정 일정 |
| 성적 | 학기별 과목·0학점 포함 이수학점·등급, 4.5 만점 학기/누적 평점, P/NP 처리, 학기·과목 목표와 예상 평점 |
| 공부 공간 | 학기 선택, 과목·교수·강의실 검색, 정규/개인 공부 분류, 최근 활동 이어가기 |
| 자료함 | 업로드, 제목 검색·요약 필터, 이동·삭제, 비동기 처리 상태·오류 복구 |
| 학습 | 요약, PDF 분할 보기, 출처 이동, 자료 챗·자유 챗, 문제 생성(시험지 형식: 풀이 먼저 출제·독립 재풀이·수식·코드 표시, 출제 방식 3개)·기출 추출·채점·오답, FSRS 복습, 풀이별 회고 |
| 일정 | 월·주·일·연 뷰, 일정 CRUD, 자연어 입력(제목 정리·장소·반복·알림 추출, 요일 선택 초안), 단축키·우클릭 이동·복제, 시간표·강의계획서 추출·확인·저장, ICS·학업 데이터 JSON 내보내기 |
| 도구 | 도구 카탈로그의 과제·발표·시험 11개 항목. 과제 도우미·채팅·제출 전 검토·발표·리포트·벼락치기·독후감·커스텀 도구와 공부·복습 연결. 최신 검색은 작업 트리에 있음 |
| 계정 | 이메일/Google 로그인, 가입 동의·만 14세 확인, 온보딩, 비밀번호 재설정, 전체 로그아웃·계정 삭제, TOTP 등록 UI |
| 요금·설치 | `/plans`에서 요금제(무료·플러스·맥스, AI 구독 할인)와 설치형 앱(Mac·Windows) 안내. 베타 무료, 결제 미연동. [설치형 앱](docs/DESKTOP-APP.md) |
| 운영 | 피드백 수집·관리, 작업 상태, 사용자별 데이터 격리, 호출 제한 |

**운영 확인:** 일정 알림과 시험 준비실의 DB 설정을 확인했다. 작업 복구와 일정 알림 예약은 활성 상태이며, 실기기 푸시 수신과 실제 학생의 준비실 재사용은 후속 검사 항목이다. [알림 운영](docs/PUSH-REMINDERS.md) · [시험 준비실](docs/STUDY-PLANS.md)

**계정 연결:** `yt030625@archcampus.kr`은 다음 메일에서 수신을 확인했다. 서비스 웹 주소는 Vercel 주소를 사용한다. ChatGPT는 로컬 계정 연결·모델 선택을 구현했고, OpenAI 대기 신청을 제출했다. Claude는 Anthropic에 문의를 접수했다. [운영 점검과 공급자별 상태](docs/audit/2026-12-05-workspace-refresh.md)

**아직 제공하지 않음:** 매일 복습 푸시, 외부 캘린더 양방향 동기화, 결제(요금제별 서버 한도는 베타 동안 기록만), 친구 초대 보상, 합격·코호트 성과 통계, 팀플·진로 위저드. MFA 로그인 화면·서버 AAL2 검증과 DB 직접 접근 제한 정책은 운영 DB에 적용했다. 복구 코드는 아직 제공하지 않는다.

## 실행

Node.js는 배포 환경과 같은 24.x 권장. 정확한 설치 버전은 `package-lock.json` 기준.

```sh
npm ci
# 신뢰하는 프로젝트 설정으로 .env.local 구성 (비밀 키 커밋 금지)
npm run verify:env
npm run dev
```

`verify:env`는 설정·Auth·DB·Storage를 읽기 전용으로 확인한다. 키 값이나 사용자 행 내용은 출력하지 않는다. AI 생성 요청은 보내지 않는다.

```sh
npm run verify:env -- --models   # 현재 라우팅 모델의 API 가용성 추가 확인
npm run test                   # 단위 테스트; 실제 AI 평가는 기본 건너뜀
npm run test:e2e                # 로컬 3010, 모바일·태블릿·노트북
npm run test:prompt-flows      # 실제 API·요약·문제·일정, 임시 계정·기존 키 AI 과금; 서버 필요
npm run test:learning-flows    # 실제 DB 임시 계정·모바일 회고·1,005개 일정 백업; 실행 중인 서버 필요
npm run typecheck
npm run verify:migrations       # 로컬 SQL 목록과 연결 DB 이력만 비교
npm run build
npm run check                  # 소스 코드 규칙 검사; 문서 링크는 check:docs
```

`E2E_BASE_URL`은 테스트할 외부 주소, `E2E_STORAGE_STATE`는 전용 테스트 계정의 세션 파일이다. 세션 파일은 비밀정보이며 커밋하지 않는다. `test:learning-flows`는 `.env.local`의 Supabase에 임시 계정 2개와 검증 데이터를 생성하고 끝나면 삭제한다. AI 호출·메일 발송은 하지 않는다. UI 테스트 일부는 로컬 개발용 예시 데이터와 가짜 네트워크 응답을 사용한다. 테스트 통과를 실제 AI 품질·다른 사용자 데이터 격리 전체 검증으로 해석하지 않는다.

## 기술 구성

Next.js App Router · React 19 · TypeScript · Tailwind CSS 4 · Supabase Auth/Postgres/Storage · Vercel AI SDK 6 · Zod · Vitest · Playwright/axe · Biome. 버전과 도입 후보는 [기술 도구 점검](docs/TOOLCHAIN.md)에 정리했다.

- 모델 선택의 단일 출처: `src/lib/claude.ts`의 **`getModelIdFor()`/`resolveModel()`**. `TOOL_MODEL`만 읽으면 분기에서 바뀌는 기본값을 놓친다.
- 코드 기본값(2026-12-18): 요약·문제·채팅·강의 정리 Haiku 5.5, 요약 검수·발표·과제·독후감·벼락치기·시간표·강의계획서 Gemini 4 Hydrogen, 받아쓰기·채점·일정·OCR Gemini 3.5 Flash-Lite. 운영 환경변수가 우선한다. 근거는 [AI 모델 기준](docs/AI-MODELS.md).
- Google 기본 경로는 `GOOGLE_GENERATIVE_AI_API_KEY`, Anthropic을 선택한 경로는 `ANTHROPIC_API_KEY` 필요. 자동으로 다른 회사의 모델로 전환되는 장애 복구를 가정하지 않는다.
- 자료: PDF/DOCX/PPTX/XLSX/TXT/MD 및 이미지. HWP/HWPX는 별도 변환 서비스 설정 필요. 구형 DOC/PPT/XLS는 기본 파서에서 거절한다.
- 마이그레이션은 0001~0063이 저장소에 있다(0062 가입 동의, 0063 채팅 삭제 후 비용 유지는 운영 적용). 새 환경의 DB 상태는 `npm run verify:migrations`로 확인한다.
- 분산 호출 제한: `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`. 없으면 **Supabase 공유 제한**을 사용한다. 공유 저장소 장애·운영 설정 누락은 503으로 차단하며 메모리는 공유 저장소가 없는 개발/테스트 전용이다.

## 개발과 배포

- 이 Next.js 버전의 로컬 가이드 `node_modules/next/dist/docs/`를 먼저 읽는다.
- 입력 검증, 서버 사용자 확인, `owner_id` 제한, 파일 경로 검증을 유지한다.
- `/dev/*`, `/dashboard/dev/*`는 운영에서 차단한다. 개발용 사용자 fallback도 운영에 적용하지 않는다.
- 디자인의 현재 기준은 [ARCH-CAMPUS-STYLE.md](docs/design/ARCH-CAMPUS-STYLE.md).
- 기존 Vercel 프로젝트는 `arch-campus`. 배포 요청 시 `vercel deploy --prod`; 완료 후 인증된 화면과 비로그인 접근을 별도로 확인한다. Git 브랜치와 운영 배포는 동일하다고 가정하지 않는다.
- 과거 조사·수치·계획은 당시 기록이다. 가격·모델 지원·보안 수정은 공식 자료와 현재 테스트로 재확인한다.
