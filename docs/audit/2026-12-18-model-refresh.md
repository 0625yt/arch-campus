# 기능별 AI 모델 재검토 — 2026-12-18

목표: 기능마다 품질을 지키면서 요금제(무료·플러스·맥스) 원가를 가장 낮게 만드는 모델로 바꾼다. 가격은 공식 문서, 성능은 Artificial Analysis 지수(AA, 높을수록 좋음)를 기준으로 했다. 한국어 공개 벤치마크는 없어서 `npm run test:model-refresh-live`와 기존 실제 평가로 확인한다.

## 1. 바뀐 시장 상황

| 모델 | 입력/출력 (100만 토큰당) | AA 지수 | 비고 |
|---|---|---|---|
| Claude Haiku 5.5 | $0.10 / $0.50 (100K 초과 시 5배) | high 38, max 43 | 2026-10-07 출시. 3.8 Flash보다 높음 |
| GPT-6 Luna | $0.10 / $0.50 | max 28~38 | Haiku 5.5와 같은 가격에 성능 낮음. 우리 코드에 OpenAI 연결 없음 |
| Gemini 3.5 Flash-Lite | $0.30 / $2.50 | – | 안정판, 종료 예고 없음 |
| Gemini 3.6 / 3.8 Flash | $0.75 / $3.75 → **2027-01-01부터 $1.50 / $7.50** | 3.8 high 31 | 다음 달 두 배 |
| Gemini 4 Hydrogen | $1.50 / $7.50 (캐시 $0.075) | low 27, medium 41, high 51 | 2026-11-12 정식 출시. thinking 기본 high, minimal 없음, 무료 등급 있음 |
| Gemini 3.1 Pro (preview) | $2 / $12 | – | 미리보기 |
| Gemini 3.1 Flash-Lite | $0.25 / $1.50, 오디오 $0.50 | – | **2027-05-07 종료 예정**, 대체 3.5 Flash-Lite |
| Gemini 2.5 Flash·Pro | – | – | 2026-12-01 종료 |
| Claude Haiku 4.5 | $1 / $5 | 약 17 | 은퇴 예정일(2026-10-15 이후) 지남 |
| Claude Sonnet 5.5 | $2 / $10 | 56 | Sonnet 4.6($3/$15)보다 싸고 좋음 |

검토했지만 쓰지 않은 것: DeepSeek V4.1 Flash(싸지만 학생 자료의 국외 이전 위험), Gemma 등 공개 모델(직접 서버를 돌리는 비용이 지금 규모에선 API보다 큼), `gemini-transcribe-1`(받아쓰기 전용이지만 분당 약 2배), GPT-6.x(같은 가격대에서 Claude·Gemini보다 이점이 없고 새 공급자 연결·약관 검토가 필요).

## 2. 결정

| 기능 | 이전 | 이후 | 이유 |
|---|---|---|---|
| 요약·문제 생성 | Haiku 5.5 | 유지 | 이미 최저가·고성능 |
| 요약 검수, 발표·과제·독후감·벼락치기 | 3.8 / 3.6 Flash | Gemini 4 Hydrogen (medium) | 1월부터 같은 단가, 성능 41 vs 31, 토큰 적음 |
| 시간표·강의계획서 Vision | 3.1 Pro preview | Gemini 4 Hydrogen (medium) | 더 싸고 정식판 |
| 자료·자유 채팅 | 3.5 Flash-Lite | Haiku 5.5 (effort low) | 입력 1/3, 출력 1/5 가격, 성능 높음 |
| 강의 녹음 정리 | 3.5 Flash-Lite | Haiku 5.5 | 같은 이유 |
| 강의 받아쓰기 | 3.1 Flash-Lite | 3.5 Flash-Lite | 3.1 종료 예정, 오디오 입력이 더 쌈 |
| AI 회고 슬롯 | Haiku 4.5 | Haiku 5.5 | 10배 싸고 은퇴 위험 없음 |
| 문제 검수·채점·분류·일정·OCR·기출 | 3.5 Flash-Lite | 유지 | 채점은 Haiku 서술형 오판 이력, 검수는 다른 회사 유지 |
| 새 `quiz-resolve`(문제 다시 풀기) | – | 3.5 Flash-Lite | 문제 생성 개편 스레드가 쓸 자리만 만듦(아직 호출 없음). 생성(Claude)과 다른 회사 |
| 설치형 앱 본인 Gemini 키 요약·문제 | 3.6 Flash | Gemini 4 Hydrogen (medium, 출력 16K) | 같은 단가, 무료 등급 있음. 앱 새 버전 필요 |

장애 대응: 채팅은 이제 Anthropic 장애 때 멈춘다(학생에게 503 안내). 자동으로 다른 회사로 넘기지 않는 기존 원칙을 유지했고, 길어지면 `CHAT_MODEL_ID=gemini-3.5-flash-lite`(·`CHAT_FREE_MODEL_ID`)로 바꿔 재배포한다.

안전장치: Haiku 5.5는 프롬프트 100K 토큰을 넘으면 요청 전체가 5배라 Flash-Lite보다 비싸진다. 채팅·강의 정리는 입력이 9만 자(한국어는 글자 수가 토큰 수의 상한)를 넘으면 Flash-Lite로 자동 전환한다. `*_MODEL_ID`로 고정한 경우는 전환하지 않는다.

## 3. 비용 영향 (추정)

`docs/research/2026-12-13-pricing/model_plans_v3.py`의 단가만 바꿔 다시 계산했다. 질문 4.5원 → 1.6원, 녹음 1시간 서버 처리 140원 → 117원, 강의계획서 월 180원 → 167원. 요약 검수·과제 도우미·벼락치기는 원래 모델이 3.x Flash 인상 후 가격으로 잡혀 있어 그대로 두었다(보수적).

| 항목 | 이전 | 이후 |
|---|---|---|
| 플러스 1명 평균 원가 | 2,352원 | 2,017원 |
| 맥스 1명 평균 원가 | 6,742원 | 5,629원 |
| 맥스(내 AI) 학기권 한도까지 이익 | -613원 | +1,600원 |
| 1만 명 1년 월평균 손익 | +191만 원 | +240만 원 |
| 손익분기(유료 6%) | 1,503명 | 1,259명 |

실제 단가는 thinking 토큰과 캐시 적중률에 따라 달라진다. 운영 반영 뒤 `/admin/usage`의 도구별 비용으로 다시 확인한다.

## 4. 검증

- 단위 테스트: 라우팅 기본값, 긴 입력 전환, Hydrogen thinking medium, 채팅 effort low, 새 단가.
- 실제 AI(비용 발생, `.env.local` 필요): `test:model-refresh-live`(채팅 근거·함정 질문, 요약 검수, 시간표 이미지, 강의 정리), `test:wizard-upgrade-live`(발표·보고서·벼락치기·독후감), `test:model-upgrade-live`(요약·문제). 받아쓰기는 실제 강의 녹음 파일로 따로 확인한다.

## 출처

- Google 가격: https://aistudio.google.com/docs/pricing , 종료 일정: https://aistudio.google.com/docs/deprecations
- Claude 모델·가격: https://platform.claude.com/docs/en/models/overview , 은퇴 일정: https://platform.claude.com/docs/en/about-claude/model-deprecations
- OpenAI 가격 정리: https://benchlm.ai/openai/api-pricing
- AA 지수 비교: https://moelueker.com/blog/gemini-4-hydrogen-vs-flash-haiku-luna , https://techjacksolutions.com/ai-brief/claude-haiku-5-5-benchmark-pricing-artificial-analysis/ , https://dev.to/aihubmix/gemini-4-hydrogen-vs-gemini-38-flash-is-the-upgrade-worth-it-1j5g , https://slash-digital.io/en/insights/ai-models-2026/
