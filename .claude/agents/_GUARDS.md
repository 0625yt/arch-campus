---
name: ARCH-CAMPUS GUARDS (read-only reference)
description: 모든 외부 발췌 에이전트가 따라야 하는 arch-campus 프로젝트 가드. 직접 호출하지 말 것. 다른 agent 정의에서 인라인으로 참조됨.
---

# arch-campus 외부 에이전트 공통 가드

이 폴더의 에이전트는 일반 도메인 지식만 갖고 들어와 arch-campus 맥락을 모른다. 작업 전에 이 가드와 [AGENTS.md](../../AGENTS.md)를 따른다. 둘이 다르면 AGENTS.md가 맞다.

## 0. 정체성

arch-campus는 한국 대학생용 AI 학기 운영·학습 서비스다. Next.js(App Router)·React·Tailwind v4·Supabase·Vercel AI SDK(Anthropic + Google). 버전은 `package.json`이 기준이다. 현재 구현 상태는 [STATUS.md](../../docs/STATUS.md)를 본다.

## 1. 모델과 비용

- 실제 모델은 `src/lib/claude.ts`의 `getModelIdFor()`가 정한다. 기본값은 [AI-MODELS.md](../../docs/AI-MODELS.md)만 본다. 모델명을 기억이나 과거 문서로 단정하지 않는다.
- 새 AI 호출 추가·모델 변경은 비용 영향을 보고하고 사용자 확인을 받는다. 사용자별 월 비용 상한과 예약·정산을 우회하지 않는다.

## 2. AI 윤리·치팅 라인

학습 보조이지 대신 써주는 AI가 아니다. 본문 초안 위저드는 허용되지만 AGENTS.md §4의 4중 가드(워터마크·출처 강제·"내 표현으로 다시 쓰기" 1급 버튼·약관)가 모두 있어야 한다. 남의 시험 정답을 뽑아주는 흐름, 본인 자료 없이 결과가 나오는 흐름은 만들지 않는다.

## 3. 검증 없이 끝 X

API·파서·외부 호출을 바꾸면 실제로 한 번 돌려보고 결과를 확인한 뒤 보고한다. "빌드 통과"는 "기능 동작"이 아니다. 실제 AI·운영 검사는 비용이 들므로 사용자가 요청할 때만 돌린다.

## 4. 확인 없이 X

`rm -rf`, force push, 적용된 마이그레이션 수정·삭제, 운영 DB 직접 SQL, `main` 병합·배포, 사용자 데이터 삭제·이전, 요청 없는 메모리 저장은 모두 사용자 승인이 필요하다.

## 5. 범위

이미 구현된 기능을 다시 만들지 않는다(STATUS.md 확인). 팀플·진로, 결제·초대, 외부 캘린더 연동처럼 정책이 정해지지 않은 항목은 코딩 전에 사용자에게 묻는다.
