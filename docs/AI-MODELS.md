# AI 모델 운영 기준 — 2027-01-02

실제 호출 모델은 [`getModelIdFor()`](../src/lib/claude.ts)가 환경변수를 반영해 결정한다. `TOOL_MODEL`은 환경변수가 없는 기본값과 일치한다. 2026-12-18 전체 재검토의 근거·가격·비용 영향은 [모델 재검토 보고서](audit/2026-12-18-model-refresh.md)에, 2027-01-02 재점검은 [2027-01-02 모델 점검](audit/2027-01-02-model-survey.md)에 있다. 과거 비용 실측은 [COST.md](COST.md), 세부 내용 품질과 대용량 처리 변경은 [학습 품질 보고서](audit/2026-10-15-study-quality.md)를 참고한다.

## 기본 모델

| 작업 | 기본값 | 판단 |
|---|---|---|
| 요약·문제 생성 | `claude-haiku-5-5` | 내용 감사에서 핵심 25/26 보존. 실제 누락은 요약 검수로 보충. 문제는 구조·근거·중복·독립 검수 후 저장 |
| 요약 내용 검수 | `gemini-helium` (thinking medium) | 2027-01-02 Hydrogen에서 교체. 같은 단가($1.50/$7.50)에 성능 지수 55(Hydrogen 51), 첫 글자가 더 빠름. 생성(Claude)과 다른 회사가 검수 |
| 발표·과제 체크리스트·독후감·벼락치기 | `gemini-helium` (thinking medium) | 같은 이유로 Hydrogen에서 교체. 실제 평가는 `test:wizard-upgrade-live` |
| 강의계획서 Vision | `gemini-helium` (thinking medium) | Hydrogen에서 교체(같은 단가) |
| 시간표 Vision | `gemini-4-hydrogen` (thinking medium) | 시간표 인식 수정 작업이 따로 판단할 때까지 유지. `TIMETABLE_MODEL_ID=gemini-helium`으로 바꿀 수 있음 |
| 자료 채팅·자유 채팅 | `claude-haiku-5-5` (effort low) | Flash-Lite보다 입력 1/3, 출력 1/5 가격에 성능 지수가 높음. 입력이 9만 자를 넘으면 Haiku 5.5의 100K 할증 구간이라 `gemini-3.5-flash-lite`로 자동 전환 |
| 강의 녹음 정리 | `claude-haiku-5-5` | 텍스트 단계. 위와 같은 긴 입력 자동 전환 |
| 강의 받아쓰기 | `gemini-transcribe-1` | 2026-12-18 교체. Google 받아쓰기 전용 모델(12/10 정식). 단어별 시각, 요청당 8시간, 출력 잘림 없음. 오디오 $1.25/1M(초당 25토큰)·출력 $7.50/1M, 1시간 약 $0.19. 한국어 TTS 실측 글자 오류 0%(3.5 Flash-Lite 5.7%). REST `audioTranscriptionConfig`로 직접 호출. 비교는 [STT 비교](audit/2026-12-18-stt-comparison.md). Google 모델만 허용. [강의 녹음](LECTURE-RECORDING.md) |
| 문제 검수·다시 풀기·보조 채점·분류·기출·일정·OCR·리포트 구조 | `gemini-3.5-flash-lite` | 채점 15개 경계 사례 통과. Haiku의 서술형 오판이 관찰돼 채점 유지. 검수·다시 풀기(`quiz-resolve`)는 생성과 다른 회사 |
| AI 회고 예약 슬롯 | `claude-haiku-5-5` | Haiku 4.5는 공식 은퇴 예정일(2026-10-15 이후)이 지나 10배 싼 5.5로. 현재 서비스의 AI 호출 없음 |

설치형 앱의 학생 본인 Gemini 키는 요약·문제에 `gemini-4-hydrogen`(thinking medium, 출력 16K), 질문에 `gemini-3.5-flash-lite`를 쓴다(`desktop/src/gemini-runner.cjs`, 앱 새 버전 게시 후 반영).

`wizard-exam`은 현재 호출자가 없는 예약 슬롯이다. 모델을 바꾼 사실을 새 기능 제공으로 세지 않는다.

## 개인 구독 연결

- 설정의 "AI 연결" 칸(`src/app/dashboard/settings/ai-connections.tsx`)이 운영에도 보인다. 공급자 목록과 켜는 조건은 `src/lib/ai-connections.ts` 한 곳에 있다. 학생은 API 키 없이 공급자 버튼으로 로그인한다. 버튼은 공급자의 OAuth 로그인 경로(`loginPath`)를 구현하고 운영 환경변수(`AI_CONNECT_OPENAI`·`AI_CONNECT_ANTHROPIC`·`AI_CONNECT_GOOGLE`)를 `1`로 둘 때만 열린다. 지금은 셋 다 "준비 중"이다.
- 로컬의 ChatGPT 로그인과 모델 선택은 공식 Codex CLI를 사용하며 요약·출제를 실행하는 경로와 아직 연결되지 않았다.
- OpenAI의 외부 웹서비스용 구독 사용 대기 신청을 제출했다. 운영 배포는 OpenAI의 구독 사용 권한과 웹 OAuth 클라이언트 심사 후 진행한다. [OpenAI 연동 안내](https://developers.openai.com/siwc/quickstart)
- 설치형 앱에서는 학생 PC의 공식 Claude Code를 실행하는 방식으로 Claude 구독을 쓸 수 있다. 조건과 구현은 [설치형 앱](DESKTOP-APP.md).
- Anthropic 도입 문의는 접수를 확인했다. Claude 계정 구독과 API의 Linked billing은 서로 다른 정책이다. [Claude 지원 정책](https://code.claude.com/docs/en/legal-and-compliance)
- Gemini API는 프로젝트 기준으로 사용량을 관리한다. 개인 구독으로 arch-campus의 외부 API 요청을 처리할 공개 승인 경로는 확인되지 않았다. [Gemini API 요금과 한도](https://ai.google.dev/gemini-api/docs/pricing)

## 지정 및 되돌리기

우선순위는 **명시적 모델 ID → 도구별 공급자 → 전역 Google → 기존 티어 설정 → 기본값**이다. ID 설정은 서버 환경변수로만 제공하며 사용자 요청에서 받지 않는다.

```dotenv
# 2026-12-18 교체를 기능별로 되돌릴 때
CHAT_MODEL_ID=gemini-3.5-flash-lite
SUMMARY_VERIFY_MODEL_ID=gemini-4-hydrogen
# 2027-01-02 Helium 교체를 되돌릴 때(기능별)
PRESENTATION_MODEL_ID=gemini-4-hydrogen
SYLLABUS_MODEL_ID=gemini-4-hydrogen
TIMETABLE_MODEL_ID=gemini-3.1-pro-preview
# 받아쓰기를 범용 모델 경로(90분 구간·[MM:SS] 줄)로 되돌릴 때
LECTURE_TRANSCRIBE_MODEL_ID=gemini-3.5-flash-lite
# 요약을 이전 모델로 되돌릴 때
SUMMARY_MODEL_ID=gemini-3.5-flash-lite
# 발표를 이전 모델로 되돌릴 때
PRESENTATION_MODEL_ID=gemini-3.6-flash
# 과제 체크리스트와 독후감은 같은 라우팅을 공유
WIZARD_ASSIGNMENT_MODEL_ID=gemini-3.6-flash
WIZARD_CRAM_MODEL_ID=gemini-3.6-flash
# 특정 기능만 Anthropic 사용. 명시 ID가 있다면 먼저 제거한다.
QUIZ_MODEL_VENDOR=anthropic
QUIZ_MODEL=sonnet
```

접두사는 `SUMMARY`, `SUMMARY_VERIFY`, `CLASSIFY`, `QUIZ`, `QUIZ_GRADE`, `QUIZ_VERIFY`, `QUIZ_RESOLVE`, `PRESENTATION`, `WIZARD_ASSIGNMENT`, `WIZARD_EXAM`, `WIZARD_CRAM`, `REPORT_STRUCTURE`, `SYLLABUS`, `TIMETABLE`, `POST_MORTEM`, `EVENT_PARSE`, `EXAM_EXTRACT`, `EXAM_SOLVE`, `CHAT`, `CHAT_FREE`, `PDF_OCR`, `LECTURE_TRANSCRIBE`, `LECTURE_NOTES`이다.

ID는 코드 `MODELS`의 허용 목록으로 검증한다. 현재 허용값은 `gemini-helium`, `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-3.1-pro-preview`, `gemini-2.5-flash`, `gemini-2.5-pro`, `claude-haiku-5-5`, `claude-haiku-4-5`, `claude-sonnet-4-6`, `claude-sonnet-5`, `claude-sonnet-5-5`, `claude-sonnet-5-6`. 2.5 Flash·Pro는 2026-12-01에 종료돼 Google이 다른 모델로 돌려보낸다. 쓰지 않는다. 알 수 없는 ID는 유료 요청 전에 오류로 중단한다. 오래된 모델은 계정별 가용성을 먼저 확인한다.

`LLM_VENDOR=google|gemini`는 Google을 강제하지만 도구별 `*_MODEL_VENDOR=anthropic|claude`를 존중한다. 과거 `EXTRACT_MODEL`, `CHAT_MODEL`, `CHAT_FREE_MODEL`, `SYLLABUS_MODEL`, `QUIZ_GRADE_MODEL`, `QUIZ_VERIFY_MODEL` 설정도 지원한다. `QUIZ_MODEL`은 Anthropic 공급자를 선택했을 때만 사용한다. 옛 티어 이름 `haiku`·`sonnet`과 Anthropic 공급자 기본값은 2026-12-18부터 `claude-haiku-5-5`·`claude-sonnet-5-6`을 뜻한다(2027-01-02부터 Sonnet 5.6, 단가는 5.5와 같은 $2/$10). `PDF_OCR_VENDOR=off|none`은 PDF OCR을 비활성화한다. `PDF_OCR_VENDOR=anthropic`은 모델 ID나 공급자가 별도로 지정되지 않았을 때 OCR 공급자로 Anthropic을 선택한다.

기능은 지정된 모델로만 실행한다. 공급자가 크레딧 부족이나 결제 계정 오류를 반환하면 작업을 중단한다. 학생에게는 서비스 사정이라는 안내만 보이고(학생이 충전할 수 없으므로), 공급자와 원인은 서버 로그 `[ai-billing]`과 관리자 피드백 분석 화면에 남는다. 결제 상태를 해결한 뒤 같은 기능을 다시 실행한다.

## 비용 및 검증

[Google 공식 가격](https://ai.google.dev/gemini-api/docs/pricing)에 따르면 3.6/3.8 Flash는 2026년 말까지 입력/출력 100만 토큰당 $0.75/$3.75, 이후 $1.50/$7.50이다. 코드의 비용 추정은 할인 종료 뒤의 **$1.50/$7.50**을 사용한다. 할인·암묵적 캐시를 반영하지 않는 보수적 추정이며 실제 공급자 청구액이 아니다. Flash-Lite는 $0.30/$2.50으로 추정한다. Gemini 4 Hydrogen과 Gemini Helium은 $1.50/$7.50(캐시 $0.075, thinking 토큰은 출력 단가), Sonnet 5.5·5.6은 $2/$10이다. 과거 저장된 비용을 소급 변경하지 않는다.

```bash
npm run verify:env -- --models
npm run test:model-upgrade-live
npm run test:wizard-upgrade-live
npm run test:prompt-tools-live
npm run test:model-refresh-live
```

첫 명령은 연결/메타데이터만 읽는다. 나머지는 가상 자료로 실제 AI를 호출하므로 비용이 발생한다. 비교 검사는 `.tmp/model-upgrade.json`에 실패를 포함한 결과를 기록한다. 기능별 품질 검사는 별도로 실행한다. 단일 실행의 가상 자료 통과는 모든 실제 강의의 품질 보장을 뜻하지 않는다.

새 모델을 추가할 때 ID·가격·생성/스트리밍 옵션·해당 기능의 품질 평가를 함께 검토한다. Google의 [모델 목록](https://ai.google.dev/gemini-api/docs/models)과 [종료 공지](https://ai.google.dev/gemini-api/docs/deprecations), Anthropic의 [현행 모델](https://platform.claude.com/docs/en/models/overview)을 확인한다. Gemini 4 Argon은 메타데이터 접근만 확인했다. Haiku 5.5는 후속 실제 평가 뒤 요약·문제 생성에 채택했다.


Haiku 5.5는 프롬프트 100K 토큰까지 입력/출력 $0.10/$0.50, 초과 시 $0.50/$2.50이다. 1시간 캐시 쓰기 $0.20/$1.00, 읽기 $0.01/$0.05도 문맥 임계값을 따른다. AI SDK의 전체 입력 토큰에서 캐시 읽기·쓰기를 빼고 해당 단가로 각각 계산해 중복 청구 추정을 피한다. 추가한 요약 검수 비용은 생성 모델 단가 절감과 별개로 합산하며, 전체 파이프라인 비용 절감을 보장하지 않는다.
