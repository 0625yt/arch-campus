# arch-campus 트렌드·플랫폼 조사 (2026-12-10)

주의: 이 세션의 WebFetch 한도(시간당 100회, 공유)가 중간에 소진되어 일부 항목은 검색 결과 제목/스니펫 수준에서 멈췄다. 해당 항목은 "미확인"으로 표시했다. 숫자는 출처 URL과 조회일을 붙였고, 내 계산은 "추정"으로 표시했다.

## 1. AI 학습 도구 기능 트렌드

확인된 사실
- NotebookLM(2025-09-08 공식 블로그): 플래시카드·퀴즈(주제·난이도 지정, 링크 공유, "explain"으로 인용 달린 해설), 보고서 포맷 확장(브리핑·스터디가이드), Learning Guide(답 대신 질문으로 유도하는 튜터), 오디오 오버뷰 Brief/Critique/Debate 포맷, 비디오 오버뷰, OpenStax 교재 노트북, Canvas/Schoology 연동. https://blog.google/innovation-and-ai/models-and-research/google-labs/notebooklm-student-features/ (조회 2026-12-10)
- NotebookLM 2026-03-20 업데이트와 "Cinematic Video Overviews" 존재는 검색 결과 제목으로만 확인, 세부 내용 미확인. https://workspaceupdates.googleblog.com/2026/03/new-ways-to-customize-and-interact-with-your-content-in-NotebookLM.html , https://9to5google.com/guides/notebooklm
- 범용 AI 3사의 학습 모드: ChatGPT Study Mode(2025-07-29), Gemini Guided Learning(2025-08-06), Claude learning modes(2025). 모두 "답 대신 단계별 유도"가 핵심. https://techcrunch.com/2025/07/29/openai-launches-study-mode-in-chatgpt , https://techcrunch.com/2025/08/06/google-takes-on-chatgpts-study-mode-with-new-guided-learning-tool-in-gemini/ , https://www.tomsguide.com/ai/claudes-new-learning-modes-take-on-chatgpts-study-mode-heres-what-they-do (제목·날짜 수준만 확인)
- Quizlet/Coconote/Knowt/StudyFetch(Spark.e), ChatGPT Pulse 세부: 이번 세션에서 1차 출처 미확인. 공개 자료 확인 못 함.

판단 (추정)
- 2026년 table stakes: 자료 기반 요약+인용, 퀴즈/플래시카드 자동 생성, 소크라틱(유도형) 튜터 모드, 오디오 요약. 범용 AI 3사가 모두 무료로 제공하므로 이것만으로는 차별화가 어렵다.
- 차별화 후보: 시간표·성적·캘린더·강의계획서와 결합된 학사 맥락, FSRS 복습 스케줄과 시험 플래너 연동, 한국 대학 특화(수강신청·학점 체계·LMS), 강의 녹음 → 노트 → 퀴즈의 한 흐름, 아침 다이제스트. CLAUDE.md §4의 AI 윤리 라인은 학교 정책 리스크 측면에서 오히려 방어력이다.
- 음성 튜터·에이전틱 학습계획은 위 3사가 확장 중일 가능성이 높으나 확인한 출처가 없다. 미확인.

## 2. iOS PWA 한계 (2026)

확인된 사실
- 웹 푸시: iOS 16.4부터, 홈 화면에 설치한 웹앱에서만. iOS/iPadOS 18.4에 Declarative Web Push(설치 앱 한정). iOS 26부터 모든 사이트를 기본적으로 홈 화면 웹앱으로 추가 가능. 배지 API 16.4+. getUserMedia 13.0+, MediaRecorder 14.5+. Background Sync / Periodic Background Sync / Background Fetch 미지원. Persistent storage 15.2+, 로그인 쿠키가 설치 앱으로 복사 17.2+. 출처: https://firt.dev/notes/pwa-ios/ (페이지 기준 2026-10-13 갱신, 조회 2026-12-10)
- 화면 잠금 녹음: Apple 개발자 포럼 글(2025-02-11, 작성자 단독, 답변 0)은 "화면이 잠기거나 Safari가 백그라운드로 가면 WebRTC와 Web Audio가 중단된다"고 주장. 마이크 캡처나 PWA를 구분해 다룬 글은 아님. https://developer.apple.com/forums/thread/774239
  - 결론(추정): 75분 강의를 화면 잠금 상태로 PWA에서 안정적으로 녹음한다고 보장하는 공식 자료를 찾지 못했다. 안전하게는 "녹음 중 화면 켜짐 유지(Wake Lock) 전제"로 설계하고, 실기기 테스트(iOS 26)를 먼저 해야 한다. 공개 자료 확인 못 함.
- 저장소 7일 규칙: WebKit의 ITP "7일 상한"은 스크립트로 쓰는 저장소(IndexedDB 포함)를 대상으로 하는 것으로 알려져 있다. 다만 홈 화면에 추가한 웹앱은 이 규칙에서 제외된다는 것이 WebKit 쪽 설명인데, 이번 세션에서 원문 확인에 실패했다(webkit.org/?p=14403 조회 차단). Safari 탭에서만 쓰는 사용자는 7일 미방문 시 로컬 데이터가 지워질 수 있다고 보고 서버 동기화를 원본으로 두는 것이 안전하다. 미확인 항목: https://webkit.org/?p=14403 , https://developer.apple.com/forums/thread/710157
- 위젯/Live Activities: PWA에서는 불가(추정, 웹 표준에 해당 API 없음). firt.dev 페이지에도 언급 없음.

앱스토어 래핑(Capacitor/Expo)
- Guideline 4.2(최소 기능) 거절 사례가 개발자 포럼에 다수 있고, "PWA를 WebView로 포장해 심사받는" 문의 스레드가 2026년에도 올라온다. 제목 수준만 확인했고 본문 미확인. https://developer.apple.com/forums/thread/829592 , https://developer.apple.com/forums/thread/835422
- 판단(추정): 단순 웹 래퍼는 4.2 위험이 크다. 네이티브 기능(푸시, 위젯, 녹음 백그라운드, Live Activity, 생체 인증, 캘린더 접근)을 실제로 넣으면 위험이 낮아진다. 비용 숫자: Apple Developer Program 연 $99는 기억 기반이며 이번 세션에서 출처 확인 못 함, 미확인.
- 한국 학생의 네이티브 앱 기대치: 공개 자료 확인 못 함. 에브리타임 등 경쟁 앱이 모두 앱스토어에 있다는 점(아래)에서 앱스토어 노출은 사실상 기본 기대로 보는 것이 합리적이다(추정).

## 3. 위젯·잠금화면

- 위젯 리텐션 근거: Android Developers Blog 2026-05 "how gratitude widgets boosted user retention 25 percent" 제목에서 25% 리텐션 개선 사례가 있음. 본문(비교 기준, 기간) 미확인. https://android-developers.googleblog.com/2026/05/how-gratitude-widgets-boosted-user-retention-25-percent.html (단일 사례이므로 일반화 금지)
- 한국 시간표 앱 위젯: 앱스토어에 에브리타임, "심플 시간표 Widget Lite", "Timetable - Widget", Uday 등이 노출. 에브리타임 앱스토어 페이지 https://apps.apple.com/kr/app/%EC%97%90%EB%B8%8C%EB%A6%AC%ED%83%80%EC%9E%84-%EB%8C%80%ED%95%99%EA%B5%90-%EC%BB%A4%EB%AE%A4%EB%8B%88%ED%8B%B0-%EC%8B%9C%EA%B0%84%ED%91%9C/id642416310 . 위젯 지원 여부·이용자 수는 본문 미확인.
- Live Activities(집중 타이머), Apple Watch 컴플리케이션의 리텐션 효과: 공개 자료 확인 못 함.
- 판단(추정): 시간표 앱에서 "지금/다음 수업" 위젯은 핵심 습관 접점이다. PWA로는 불가하므로 네이티브 셸 도입의 가장 강한 이유가 된다. Electron 데스크톱에서는 트레이/알림으로 일부 대체 가능.

## 4. 캘린더 동기화

- Google Calendar API 쿼터 문서: https://developers.google.com/workspace/calendar/api/guides/quotas , 사용 한도: https://developers.google.com/calendar/pricing (제목 확인, 세부 수치 미확인). 무료로 쓸 수 있다고 알려져 있으나 이번 세션 미확인. 민감 스코프 사용 시 OAuth 앱 검증이 필요한 것으로 알고 있음(추정, 미확인).
- Google CalDAV 가이드: https://developers.google.com/calendar/caldav/v2/guide (OAuth 필요).
- Apple iCloud CalDAV: 앱 암호 방식 요구 등 세부는 미확인. 공개 자료 확인 못 함(이번 세션).
- ICS 구독: 서버가 읽기 전용 .ics 피드 URL을 제공하면 Google/Apple 모두 구독 가능. 장점은 심사·OAuth 불필요. 단점은 갱신 주기를 클라이언트가 정하고(Google은 수 시간~하루 지연이 흔함, 추정) 양방향 불가.
- 경쟁사별 지원 현황: 공개 자료 확인 못 함.
- 권고(추정): 1단계 ICS 구독(내보내기), 2단계 Google 양방향(OAuth 검증 일정 확보), Apple은 ICS+네이티브 EventKit(앱 셸 도입 후).

## 5. 접근성·장애학생 지원

- 한국 대학 장애학생지원센터는 한국대학교육협의회(KCUE) 자료와 각 대학 공지로 편의제공(속기·문자통역 등)을 운영. 이번 검색에서 관련 문서 목록만 확인했고 수치는 미확인. https://www.kcue.or.kr/ 하위 PDF들, https://www.easylaw.go.kr/CSA/template/hwp/csm/1288/4-2-1-5/parsed/content.view.html (대학에서의 장애학생 편의제공)
- 시장 규모·예산·경쟁 솔루션(AI 자막 도입 대학 수 등): 공개 자료 확인 못 함.
- 판단(추정): 강의 녹음 전사+요약은 청각장애·학습장애 학생에게 직접 가치가 있다. 난독 친화 글꼴/줄간격, TTS 읽어주기, 고대비, 키보드 내비게이션은 구현 비용이 낮은 차별화다. B2B는 센터가 인정하는 "편의제공 도구"로 포지셔닝해야 하는데, 녹음·전사는 교수 저작물·개인정보(CLAUDE.md §5)와 겹치므로 법무 검토 필요해 보입니다.

## 6. 인프라·AI 비용

공식 가격 (조회일 2026-12-09/10)
- Supabase(https://supabase.com/pricing.md, 2026-12-09): Pro $25/월, Team $599/월. MAU 100,000 포함 후 $0.00325/MAU. DB 8GB 포함 후 $0.125/GB. Egress 250GB 포함 후 $0.09/GB, 캐시 egress $0.03/GB. 스토리지 100GB 포함 후 $0.0213/GB. 컴퓨트 크레딧 $10 포함. 컴퓨트: Micro $10, Small $15, Medium $60, Large $110, XL $210, 2XL $410, 4XL $960, 8XL $1,870.
- Vercel(https://vercel.com/pricing, 2026-12-10): Pro $20/월(사용 크레딧 $20 포함), Active CPU $0.128/시간~, 메모리 $0.0106/GB-hr~, 함수 호출 $0.60/100만, Fast Origin Transfer $0.06/GB~. 신규 Pro 기본 on-demand 예산 $200. Enterprise는 영업 문의(공개 자료 없음).
- Gemini API(https://ai.google.dev/gemini-api/docs/pricing, 100만 토큰당, 조회 2026-12-10): 3.5 Flash 입력 $1.50 / 출력 $9.00. 3.1 Flash-Lite 입력 $0.25(오디오 $0.50) / 출력 $1.50. 3 Flash Preview 입력 $0.50(오디오 $1.00) / 출력 $3.00. 2.5 Flash 입력 $0.30(오디오 $1.00) / 출력 $2.50. 2.5 Flash-Lite 입력 $0.10(오디오 $0.30) / 출력 $0.40. 2.0 Flash/Flash-Lite는 2026-06-01 종료로 표기. 페이지 일부(마지막 약 6천자)는 읽지 못함. 코드의 모델 ID가 2.0 계열이면 이미 종료된 모델이므로 확인 필요.
- Claude(https://platform.claude.com/docs/en/about-claude/pricing, 조회 2026-12-10, 100만 토큰당 입력/출력): Haiku 5.5 $0.10/$0.50(프롬프트 100K 이하), Haiku 4.5 $1/$5, Sonnet 5.5 $2/$10, Sonnet 5 $2/$10, Sonnet 4.6 $3/$15. 모델 변경 전 비용 보고 규칙(CLAUDE.md §6)에 따라, 이 표는 참고용이다.

월 비용 추정 (전부 추정, 가정 명시)
가정: AI 호출 1인·월 20회, 호출당 입력 8K·출력 1K 토큰. 80%는 Flash-Lite 3.1, 20%는 Sonnet 5.5. 호출 단가 Flash-Lite 약 $0.0035, Sonnet 약 $0.026 → 1인당 약 $0.16. 녹음 전사는 MAU의 10%가 월 20시간 사용, 오디오 1시간 = 약 11.5만 토큰(초당 32토큰, 추정)을 Flash-Lite 오디오 $0.50/M으로 계산 → 사용자당 약 $1.15, MAU 평균 약 $0.115. AI 합계 약 $0.28/MAU. 프롬프트 캐싱·배치 할인은 미반영. 임베딩·TTS·이미지 제외.

| MAU | AI (추정) | Supabase (추정) | Vercel (추정) | 합계 (추정) |
|---|---|---|---|---|
| 1만 | 약 $2,800 | 약 $50~100 (Pro+Small/Medium) | 약 $20~100 | 약 $3,000 |
| 10만 | 약 $28,000 | 약 $250~500 (Pro+Large, egress·스토리지) | 약 $300~1,000 | 약 $29,000 |
| 50만 | 약 $140,000 | 약 $2,500~4,000 (MAU 초과 40만×$0.00325=$1,300 + XL~2XL, Team $599 선택) | 약 $2,000~6,000 | 약 $145,000~150,000 |

핵심: 인프라보다 AI 비용이 95% 이상 지배적(추정). 전사 사용률, 호출 수, Sonnet 비중이 가장 큰 변수다. 무료 사용자 한도, 캐싱, 저가 모델 라우팅이 마진을 좌우한다. 실제 사용 로그가 없으므로 위 가정은 검증 전 가설일 뿐이다.

## 우선 후속 확인 (미확인 항목)
1. iOS 26 실기기에서 PWA 75분 녹음(화면 잠금/Wake Lock) 테스트.
2. WebKit 저장소 정책 원문(홈 화면 앱 예외 여부).
3. Apple 4.2 가이드라인 원문과 Capacitor 심사 사례 본문, 개발자 프로그램 비용.
4. Google Calendar OAuth 검증 요건, Apple CalDAV 요건.
5. Quizlet/Knowt/StudyFetch/ChatGPT Pulse 1차 출처, 위젯 리텐션 블로그 본문.
6. 코드가 쓰는 Gemini 모델 ID가 종료 모델인지(`src/lib/claude.ts`의 `getModelIdFor()`).
