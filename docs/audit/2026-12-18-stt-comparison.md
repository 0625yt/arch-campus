# 받아쓰기(STT) AI 비교 — 2026-12-18

사용자 요청: 우리 서비스에 붙일 성능·효율 최고의 음성 받아쓰기 AI를 상용 API·오픈소스·외부 도구에서 찾고, 1시간당 요금을 알려 주고, 가장 좋은 것을 붙인다.

## 결론

**Google `gemini-transcribe-1`로 교체.** 받아쓰기 전용 모델이라 범용 모델(3.5 Flash-Lite)처럼 긴 강의에서 출력이 잘리거나 이어 받기를 할 필요가 없고, 단어마다 시각이 붙고, 요청 하나로 8시간까지 처리한다. 지금과 같은 Google 키·같은 처리 업체라 개인정보 처리방침에 새 국외 수탁자를 추가하지 않아도 된다. 비용은 1시간 약 $0.10 → 약 $0.19로 오른다.

## 1시간당 요금 (2026-12-18, $1 = 1,450원)

AA-WER는 [Artificial Analysis 비스트리밍 순위](https://artificialanalysis.ai/speech-to-text/non-streaming)의 오류율이다(낮을수록 좋음). 영어 위주 데이터라 한국어 강의 성능을 그대로 말해 주지는 않는다. 공개된 한국어 강의 벤치마크는 찾지 못했다.

| 모델 | 1시간 | 원화 | AA-WER | 메모 |
|---|---|---|---|---|
| Gemini 3.5 Flash-Lite (이전) | 약 $0.08~0.10 | 120~145원 | 측정 없음 | 범용 LLM. 한국어 TTS 실측 글자 오류 5.7%(영어 용어를 로마자로 씀) |
| **Gemini Transcribe 1 (채택)** | **약 $0.19** | **약 280원** | **2.14%** | 12/10 정식. 단어 시각, 8시간, 사용자 어휘 1,000개. 화자 구분은 15분 이하만 |
| Gemini 3.5 Transcribe | 약 $0.30 | 435원 | 2.54% | Transcribe 1이 대체 |
| ElevenLabs Scribe v3 | $0.20 | 290원 | 1.87% | 정확도 1위권. 새 국외 수탁자(미국) |
| Microsoft MAI-Transcribe-2.5 | $0.10 | 145원 | 1.88% | 12/31까지 할인가, 한국어 지원 미확인 |
| Mistral Voxtral Mini Transcribe 3 | $0.21 | 305원 | 2.00% | |
| AssemblyAI STT-3.7 | $0.21 | 305원 | 2.44% | |
| Soniox v6 (파일) | $0.10 | 145원 | 2.86% | 한국어 최고라고 홍보(수치 없음). 음성 저장 안 함 |
| OpenAI GPT Transcribe | $0.27 | 390원 | 3.25% | |
| Deepgram Nova-3 다국어 | $0.31 | 450원 | 5.10% | |
| Groq Whisper Large v3 Turbo | $0.04 | 58원 | 4.48% | 싸지만 부정확 |
| 리턴제로(RTZR) | 약 $0.69 | 1,000원 | — | 국내 |
| 네이버 CLOVA Speech | 약 $0.83 | 1,200원 | — | 국내, 15초 단위 올림 |
| Qwen3-ASR 1.7B, Whisper large-v3 (오픈소스) | API 요금 없음 | — | 영어 Open ASR 5.76 / 7.44 | 한국어 지원. GPU 서버를 따로 운영해야 해서 지금 규모(Vercel 서버리스)에서는 오히려 비쌈 |

출처: [ElevenLabs 11/9 가격](https://www.usagepricing.com/blueprint/activity/elevenlabs-2026-11-09-scribe-v3-stt-price-cut), [Soniox 가격](https://soniox.com/pricing), [Soniox 한국 비교(리턴제로·CLOVA)](https://soniox.com/korea), [OpenAI gpt-transcribe](https://developers.openai.com/api/docs/models/gpt-transcribe), [Deepgram 가격](https://deepgram.com/pricing), [Gemini Transcribe 1 가격·제한](https://www.datastudios.org/post/google-gemini-transcribe-1-api-pricing-1-25-per-1m-audio-tokens-37-percent-cheaper), [Transcribe 1 vs 3.5·MAI 비교](https://www.beri.net/article/google-gemini-transcribe-1-live-1-0-19-per-hour-37-percent-cut-15-minute-diarization-limit-no-batch-tier-vs-mai-transcribe-2-5-migration-checklist), [Gemini 받아쓰기 API 문서](https://ai.google.dev/gemini-api/docs/generate-content/transcribe), [Qwen3-ASR](https://github.com/QwenLM/Qwen3-ASR), [비교표](https://www.layer3labs.io/comparisons/best-speech-to-text-apis).

## 실측 (사용자 Mac, 운영과 같은 Google 키)

macOS `say -v Yuna`로 만든 45.3초 한국어 강의 음성(스택·큐, "이 부분은 시험에 나옵니다" 포함). 깨끗한 합성음이라 실제 강의실 녹음보다 쉽다.

| 모델 | 글자 오류율 | 걸린 시간 | 메모 |
|---|---|---|---|
| gemini-transcribe-1 (단어 시각) | 0.00% | 2.3초 | 오디오 1,135토큰(초당 약 25), 출력 167토큰 |
| gemini-3.5-transcribe (단어 시각) | 0.00% | 2.3초 | |
| gemini-3.5-flash-lite | 5.68% | 2.3초 | "push와 pop", "EnQ와 DeQ"처럼 로마자로 씀 |

응답 모양: `candidates[0].content.parts[]`마다 `text`와 `audioTranscription.words[{word, startOffset:"1.080s", endOffset}]`. 문장 부호는 단어에 붙어 온다. 단어 시각을 켜지 않으면 `words`가 없다.

## find-skills 결과

`npx skills find speech-to-text / transcription / whisper`로 찾았다(설치 안 함). Gemini API 일반 가이드(`google-gemini/gemini-skills@gemini-api-dev`), ElevenLabs STT, Vercel AI SDK, OpenAI Whisper 스킬이 나왔지만 Gemini 받아쓰기 전용 설정(`audioTranscriptionConfig`)을 다루는 스킬은 없었다. 그래서 REST를 직접 호출하는 작은 함수로 붙였다.

## 다음에 볼 것

- 실제 강의실 녹음(잡음·질문하는 학생 목소리)으로 Transcribe 1, Scribe v3, Soniox 3종을 다시 비교한다. Scribe가 확실히 낫다면 처리방침에 국외 수탁자를 추가하는 법무 검토와 함께 바꾼다.
- 과목 용어를 `customVocabulary`로 넣으면 더 정확해질 수 있지만 단어 시각과 같이 못 쓴다(3.5 Transcribe 문서 기준). Transcribe 1에서 같이 되는지 확인한다.
- 운영 Vercel 환경변수에 `LECTURE_TRANSCRIBE_MODEL_ID`가 남아 있으면 새 기본값이 적용되지 않는다.
