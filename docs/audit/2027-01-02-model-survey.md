# AI 모델 전수 점검 — 2027-01-02

대상: 학생이 본인 구독을 연결하지 않을 때 서버가 제공하는 모델 23개 기능(`TOOL_MODEL`). 본인 구독(PC 앱의 Claude·ChatGPT·본인 Gemini 키) 경로는 바꾸지 않았다.

## 가격 확인

- Anthropic(platform.claude.com 모델 목록, 2026-12-10 기준 캐시): Haiku 5.5 $0.10/$0.50(100K 넘으면 $0.50/$2.50)이 여전히 최신 Haiku. Sonnet 5.6이 새로 나왔고 5.5와 같은 $2/$10.
- Google(aistudio.google.com/docs/pricing, 2027-01-02 확인): `gemini-helium` $1.50/$7.50(캐시 $0.075), 2026-12-18 정식 출시, Hydrogen 후속. 3.5 Flash-Lite $0.30/$2.50 그대로, 더 새 Flash-Lite 없음. 3.6/3.8 Flash는 1/1부터 $1.50/$7.50. 3.1 Flash-Lite는 2027-05-07 종료 예정. `gemini-transcribe-1` 그대로.
- 제3자 지표(Artificial Analysis): Helium 지수 55, Hydrogen 51(xhigh), 첫 글자 25초 대 44초.

## 바꾼 것

| 기능 | 전 | 후 |
|---|---|---|
| 요약 검수·발표·과제 체크리스트·독후감·벼락치기·강의계획서 | `gemini-4-hydrogen` | `gemini-helium` (thinking medium, 출력 +6K 그대로) |
| 예비 Sonnet 티어(`*_MODEL=sonnet`, `*_MODEL_VENDOR=anthropic`) | `claude-sonnet-5-5` | `claude-sonnet-5-6` |

시간표는 시간표 인식 수정 작업이 따로 판단하도록 Hydrogen에 두었다.

## 실제 AI 시험(Mac, 가상 자료, 약 $0.6)

| 작업 | Hydrogen | Helium |
|---|---|---|
| 발표 | 36.8초, $0.0894 | 22.6초, $0.0550 |
| 과제 체크리스트 | 7.3초, $0.0172 | 5.6초, $0.0121 |
| 벼락치기 | 12.9초, $0.0341 | 11.5초, $0.0323 |
| 독후감 | 11.2초, $0.0244 | 8.7초, $0.0209 |
| 요약 검수 | — | 4.4초, $0.0132, 1회 통과 |

`test:wizard-upgrade-live` 5/5, `test:model-refresh-live` 5/5 통과. thinking medium과 구조화 출력에서 400 오류 없음. 같은 단가에 출력 토큰이 줄어 4개 위저드 모두 더 싸고 빨랐다.

## 바꾸지 않은 것과 이유

- 요약·문제·채팅·녹음 정리(Haiku 5.5): 더 싼 Claude 없음, Helium은 15배 비쌈.
- Flash-Lite 칸(채점·검수·다시 풀기·분류·일정·OCR 등): 검수·다시 풀기는 생성과 다른 회사여야 함. 분류를 Haiku 5.5로 시험하니 2/2 통과했지만 2.6배 느려 그대로 둠. 채점은 과거 Haiku 서술형 오판 관찰로 유지.
- 받아쓰기(`gemini-transcribe-1`): 전용 모델, 새 후속 없음.
