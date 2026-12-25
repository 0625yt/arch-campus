# AI 사용량과 비용 운영

## 관리자 화면

2026-12-05 읽기 전용 점검에서 연결 DB에 0047과 0048~0052 이력이 있다. 관리자 접근과 사용자별 집계는 권한이 있는 세션에서 별도로 확인한다. [운영 점검](audit/2026-12-05-workspace-refresh.md)

1. 새 Supabase 환경에서는 `0047_admin_ai_usage.sql` 적용 이력을 `npm run verify:migrations`로 확인한다.
2. Supabase Authentication → Users에서 관리자 본인의 사용자 UUID를 확인한다. 배포 환경 변수 `ADMIN_USER_IDS`에 UUID를 지정한다. 여러 명은 쉼표로 구분한다.
3. 새 배포에서 관리자 계정으로 로그인하고 `/admin/usage`를 연다. 조회 월과 이메일·이름·계정 ID를 입력하고 결과의 계정을 누르면 도구별 비용과 캐시 사용량을 볼 수 있다.

집계는 한국 시간 달력 월을 사용한다. 데이터는 보존된 `generations`와 `chat_messages`의 AI 답변에서 집계한다. 표시 비용은 앱의 단가표와 저장된 토큰으로 계산한 USD 추정치다. 별도 기록이 없는 호출, 공급자 측 가격 조정, 세금과 환율은 공급자 청구서에서 확인한다. 계정이 삭제되거나 사용량 기록이 지워지면 과거 합계도 달라질 수 있다.

## 운영 오류

`0048_operation_incidents.sql`을 적용한 환경에서 관리자 계정으로 `/admin/incidents`를 연다. 작업 실패와 사용자 제보에서 자료명·처리 단계·시도 횟수·오류 내용을 확인할 수 있다. 화면을 열어두면 15초마다 갱신한다. 기술 오류 기록은 비밀 값과 서명 URL 등 서버 마스킹 대상이 적용된 메시지를 저장한다.

`0050_incident_original_files.sql` 적용 후 새로 기록되는 자료 처리 오류는 비공개 저장소의 원본을 오류 카드에 연결한다. 여러 파일을 합쳐 올린 자료는 등록 시 각 원본을 연결한다. 관리자가 다운로드를 누르면 계정 권한과 파일 소유자를 확인해 60초짜리 다운로드 주소를 발급하며, 발급을 감사 로그에 기록한다. 사용자가 자료를 삭제했거나 파일 전송이 완료되지 않은 경우 원본을 내려받을 수 없다.

## 토큰·비용 상한

| 환경 변수 | 기본 동작 |
| --- | --- |
| `AI_MAX_INPUT_TOKENS` | 호출당 텍스트 추정 상한 128,000. 프롬프트 구조와 공급자 차이에 여유를 둔다. 파일·이미지는 각 파서의 페이지·파일 상한도 적용한다. |
| `AI_MAX_OUTPUT_TOKENS` | 호출당 최대 32,000. 각 도구가 요청한 출력 한도와 이 상한 중 작은 값이 적용된다. |
| `AI_MAX_CHAT_HISTORY_TOKENS` | 채팅의 이전 메시지는 최대 8,000 추정 토큰. 최근 대화부터 예산에 넣고 현재 질문과 자료 근거를 보존한다. |
| `AI_MONTHLY_BUDGET_USD` | 기존 사용자별 월 비용 제한. 설정 시 유료 작업 전 예상 비용을 예약하고 사용량 기록으로 정산한다. 예약액은 작업별(`AI_RESERVE_USD`, `src/lib/ai-budget.ts`): 질문·일정 문장 $0.01, 채점 $0.03, 문제 $0.05, 요약·시간표 $0.10, 과제 도우미 $0.15, 새 자료 $0.20, 시험 준비 $0.25, 녹음은 분당 $0.004 + 정리 $0.03. |
| `AI_REQUEST_RESERVE_USD` | 작업을 지정하지 않은 요청의 예약액(기본 $0.10). |
| `LECTURE_MONTHLY_MINUTES` | 강의 녹음 정확한 받아쓰기의 사용자별 월 분(기본 300). 결제를 열어 `BETA_FREE`가 꺼지면 무료 요금제는 0분. [강의 녹음](LECTURE-RECORDING.md) |
| `STORAGE_QUOTA_MB` | 계정별 총 저장 용량(기본 2048MB). 자료 원본과 받아쓰기 대기 중인 녹음을 합쳐 0066 `owner_storage_bytes`로 센다. 넘으면 업로드 주소 발급·서버 저장을 413으로 거절한다. |
| `UNUSED_FILE_CLEANUP` | `on`일 때만 매시간, 어느 자료도 가리키지 않는 7일 지난 업로드 파일을 100개씩 지운다(기본 꺼짐, 되돌릴 수 없음). 기준은 0069 `unused_material_files`. 올린 지 6일이 지난 파일은 등록을 막아(`assertRegistrableUploads`) 정리와 겹치지 않는다. 과제 도우미 PDF(`assignment-*`)는 기기에만 남은 초안이 쓸 수 있어 제외한다. |

입력과 출력 상한은 각각 추정 입력과 공급자 생성 제한에 적용한다. 결과가 잘리면 같은 파일에서 PDF 페이지나 문항 배치 크기를 조정한 뒤 품질을 다시 확인한다.

- 텍스트 크기 조정은 로컬 BPE 추정으로 반복하고, 모델별 정확한 동작이 필요할 때는 실제 요청 모델의 토큰 계산 API로 검증한다. [Claude SDK](https://github.com/anthropics/anthropic-sdk-typescript/blob/main/api.md), [Gemini SDK](https://github.com/googleapis/js-genai), [Gemini 토큰 가이드](https://ai.google.dev/gemini-api/docs/tokens)
