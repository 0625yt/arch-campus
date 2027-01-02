# 설치형 앱 (Windows·Mac)과 내 PC의 AI

2026-12-11: Claude 외에 ChatGPT(공식 Codex)와 Gemini(본인 API 키)를 추가했다. 설정에서 AI를 고르고, 0.2 이전 앱은 Claude만 보인다.

2026-12-06 시제품. 코드는 [desktop/](../desktop/)에 있고, 웹 쪽 연결은 설정의 "내 PC의 AI" 칸([desktop-ai.tsx](../src/app/dashboard/settings/desktop-ai.tsx))이다.

## 어떻게 동작하나

1. 학생이 arch-campus 앱(Electron)을 설치한다. 앱 창은 운영 웹앱(`https://archcampus.kr/dashboard`)을 그대로 연다. 화면·로그인·데이터는 웹과 같다.
2. 학생 PC에 공식 Claude Code가 설치되어 있으면, 설정 > 내 PC의 AI에서 "Claude로 로그인"을 누른다. 앱은 `claude auth login`을 실행하고, 로그인은 브라우저의 Anthropic 화면에서 끝난다.
3. 요약·질문·문제 만들기를 누르면 앱이 학생 PC에서 `claude -p`를 한 번 실행한다. 사용량은 학생 본인의 Claude 요금제에서 차감되고, 우리 서버와 우리 API 키는 관여하지 않는다.

PWA(`src/app/manifest.ts`)는 그대로 둔다. 휴대폰·태블릿은 PWA, 컴퓨터에서 개인 AI를 쓰려면 설치형 앱이다. 브라우저와 PWA는 학생 PC의 프로그램을 실행할 수 없어서 이 기능은 설치형 앱에서만 켜진다.

## 약관 확인 결과 (2026-12-06, 공식 문서 기준)

### Anthropic (Claude): 조건을 지키면 가능

[Claude Code 법률·준수 문서](https://code.claude.com/docs/en/legal-and-compliance)의 "Can customers offer Claude Code in their products?" 조건:

- **Commercial Terms 동의가 필요하다.** 우리 제품에서 Claude Code를 실행하려면 회사(사업자)가 Anthropic Commercial Terms에 동의해야 한다. 출시 전 Claude Console 조직을 만들어 동의해 둔다. 사업자등록 후 진행.
- **공식 바이너리를 수정하지 않는다.** 학생이 직접 설치한 `claude`를 그대로 실행한다. 로그인 방법을 막거나 숨기지 않는다.
- **우리가 사용량을 대신 내거나 중개하지 않는다.** 각 학생이 자기 구독이나 자기 API 키로 인증한다.
- **로그인 정보를 받거나 저장하지 않는다.** "developers may not collect, store, or intermediate Claude.ai credentials or session tokens". 로그인은 Anthropic 자체 화면에서 끝나야 한다. 그래서 앱은 로그인 코드를 입력받는 칸을 두지 않는다. 브라우저 자동 연결이 안 되면 학생이 터미널에서 `claude`를 직접 실행해 로그인한다.
- **이름·로고:** "Claude Code로 실행돼요"처럼 사실만 쓸 수 있다. 제품·기능 이름에 Claude·Anthropic을 넣거나 제휴처럼 보이게 하면 안 된다.
- 허용되지 않는 것: 우리 앱 안에 "Claude.ai로 로그인" OAuth를 직접 붙이거나, 학생 구독 토큰으로 우리 서버가 요청을 보내는 방식. 웹의 "AI 연결 > Claude" 버튼이 계속 "준비 중"인 이유다.

사용량: [Agent SDK 지원 문서](https://support.claude.com/en/articles/15036540)에 따르면 6월 15일 발표된 별도 크레딧 변경은 보류되어, Claude 요금제로 로그인한 `claude -p`는 지금 요금제 한도에서 차감된다. 이 정책은 바뀔 수 있으니 출시 전 다시 확인한다.

### OpenAI (ChatGPT): 공식 Codex 실행으로 켬 (2026-12-11 사용자 결정)

[듀오](https://github.com/URounder/duo)·FMAX와 같은 방식으로, 학생 PC의 공식 Codex CLI를 학생 본인 ChatGPT 로그인으로 실행한다([codex-runner.cjs](../desktop/src/codex-runner.cjs)). 로그인은 `codex login`(OpenAI 브라우저 화면)으로만 하고, `auth.json`이나 토큰은 읽지 않는다. 상용 앱이 이렇게 써도 된다는 OpenAI의 서면 허용은 아직 없어 회색지대다. 문제가 생기면 웹의 `CODEX_VISIBLE`([desktop-ai.tsx](../src/app/dashboard/settings/desktop-ai.tsx)) 한 줄로 앱 업데이트 없이 끈다.

- `codex exec --sandbox read-only --ephemeral --ignore-user-config --skip-git-repo-check`, 빈 임시 폴더, 프롬프트는 표준입력.
- 셸·앱·플러그인·훅·브라우저·컴퓨터 사용·이미지 생성 기능을 `--disable`로 끄고 웹 검색도 끈다. Codex가 모르는 기능 이름을 넘기면 실행이 실패하므로 `codex features list`로 아는 것만 넘기고, `shell_tool`을 끌 수 없는 오래된 Codex는 업데이트를 안내한다.
- 모델은 학생 요금제의 Codex 기본값을 쓰고, 생각 수준만 질문 `low`, 요약·문제 `medium`.
- `-c mcp_servers={}`로 시스템 설정의 MCP 서버도 빼고, `CODEX_HOME` 외의 `CODEX_*`·`OPENAI_BASE_URL` 환경변수는 넘기지 않는다. 답은 최종 메시지만 나오는 표준출력에서 읽는다. macOS·Linux는 별도 프로세스 그룹으로 띄워 취소 때 npm 셈과 실제 바이너리를 함께 끈다.
- 회사·학교가 관리하는 Codex 설정(`/etc/codex/*.toml`, macOS 관리 프로필, Windows ProgramData)이 있으면 우리가 끈 설정을 덮을 수 있어서 실행하지 않고 다른 AI를 고르라고 안내한다. Windows 경로는 추정이라 실기기 확인 필요.
- `CODEX_VISIBLE`은 화면 표시 스위치이고 앱의 브리지 자체는 남는다. 완전히 끄려면 앱 새 버전이 필요하다.
- 받아들인 위험(리뷰 2회 뒤): PATH에 가짜 `codex`를 둘 수 있는 사람은 이미 학생 계정으로 코드를 실행할 수 있으므로 바이너리 서명 확인은 하지 않는다. Windows에서 `%`가 든 사용자 폴더 경로는 cmd가 변수로 풀 수 있다(학생 글은 표준입력이라 무관).
- Gemini 키는 웹 화면이 아니라 앱 전용 창(`src/key-entry/`)에서 입력한다. 웹 페이지는 저장 여부만 받는다. Google 호출은 리디렉션을 따르지 않는다(`redirect: "error"`).

### Google (Gemini): 본인 API 키 (2026-12-11 사용자 결정)

Gemini CLI 구독 로그인을 다른 도구가 쓰면 계정 정지 사유다([공식 FAQ](https://geminicli.com/docs/resources/faq/)). 그래서 학생이 AI Studio에서 받은 본인 API 키를 넣는 방식으로 만들었다([gemini-runner.cjs](../desktop/src/gemini-runner.cjs)). 키는 Google 모델 목록 호출로 확인한 뒤 Electron safeStorage(운영체제 키체인)로 암호화해 앱 데이터 폴더에만 저장하고, 웹 페이지로 되돌려주지 않는다. 무료 키 입력은 Google이 서비스 개선에 쓸 수 있어 화면에 알린다. 구독 로그인(Antigravity 실행)은 "모델 대리 호출" 금지에 걸릴 수 있어 쓰지 않는다.

### Google AI 구독으로 쓰기 (실험): Antigravity + arch-campus MCP 도구

Antigravity 약관(2026-11 개정 §6)은 수정하지 않은 공식 하네스를 MCP 서버·다른 화면과 함께 쓰는 것은 허용하고, 다른 앱의 루프를 위한 "raw model proxy"로 쓰는 것은 금지한다. 그래서 우리 앱이 질문을 던지는 대신, 학생이 자기 Antigravity에게 직접 말하고 Antigravity가 우리 도구를 부르는 구조로 만들었다.

- 설정 > 내 PC의 AI > Gemini > "Google AI 구독으로 쓰기(실험)": 문서 폴더의 `arch-campus 공부/`에 자료를 넣고 폴더를 연다([study-workspace.cjs](../desktop/src/study-workspace.cjs)).
- 그 폴더의 `.agents/mcp_config.json`(작업 폴더 전용, 학생 전역 설정은 건드리지 않음)이 [study-mcp-server.cjs](../desktop/src/study-mcp-server.cjs)를 앱 실행 파일 + `ELECTRON_RUN_AS_NODE=1`로 띄운다. 학생 PC에 Node가 없어도 된다.
- 도구: `list_materials`, `read_material`, `get_study_guide`(우리 요약·문제 형식과 치팅 방지 규칙), `save_study_note`(notes/에 저장, 덮어쓰기 없음, AI 초안 꼬리말). 폴더 밖 파일은 읽고 쓰지 못한다.
- 도구는 링크·정션을 따라가지 않고(lstat, O_NOFOLLOW, realpath 확인), 자료는 앞 6만 자까지만 읽고, 노트는 덮어쓰지 않으며 본인만 읽을 수 있게(0600) 저장한다. 설정 파일은 새로 써서 바꿔치우고(링크를 따라 쓰지 않음) 학생이 직접 넣은 다른 MCP 서버는 남긴다.
- 서버는 `ELECTRON_RUN_AS_NODE`로 렌더러 샌드박스 없이 학생 권한으로 돈다. 학생 PC의 다른 프로그램이 이 폴더 설정을 고칠 수 있다면 이미 학생 권한이 있는 셈이라 받아들였다. Electron의 RunAsNode 퓨즈를 끄면 이 기능이 멈추므로 퓨즈를 바꿀 때 함께 본다.
- Google이 이 구조를 직접 확인해 준 적은 없다. 포럼 문의 글 초안은 스레드에서 사용자 확인 뒤 올린다.

### OpenAI Sign in with ChatGPT (OAuth): 아직 막혀 있음

[Sign in with ChatGPT 문서](https://developers.openai.com/siwc/token-sharing-open-source)는 ChatGPT 요금제 사용을 **오픈소스이면서 로컬에서 도는 앱**에 열어 두었다. 유료이거나 원격 호스팅 앱은 [관심 신청서](https://openai.com/form/sign-in-with-chatgpt-interest/)로 따로 승인받아야 한다. arch-campus는 비공개 상용 서비스라 승인 전에는 붙이지 않는다. 대기 신청은 이미 제출했다([AI 모델 기준](AI-MODELS.md#개인-구독-연결)).

[약관](https://openai.com/policies/sign-in-with-chatgpt-terms/)에는 "학생이 우리에게 돈을 내지 않아도 자기 ChatGPT 요금제로 쓸 수 있어야 한다"는 조건도 있다. 승인 뒤에도 ChatGPT 연결 기능을 유료 요금제 뒤에 잠그면 안 된다.

## 안전장치 ([claude-runner.cjs](../desktop/src/claude-runner.cjs))

- 학생 글은 명령줄 인자가 아니라 표준입력으로만 보낸다.
- `--tools ""`: 파일 읽기·명령 실행·웹 접근 도구를 모두 끈다.
- `--strict-mcp-config --setting-sources ""`: 학생의 MCP 서버·설정·훅을 불러오지 않는다. 매번 빈 임시 폴더에서 실행해 CLAUDE.md도 읽지 않는다.
- `--no-session-persistence`, 180초 시간 제한, 자료 6만 자·질문 2천 자 제한, 한 번에 한 작업만.
- 모델은 작업별로 고른다(`TASK_MODEL`). 자료 속 질문 답하기는 `haiku`, 요약·문제 만들기는 `sonnet`. 학생 요금제 한도를 아끼기 위해 Opus는 쓰지 않는다. 2026-12-09 실제 Claude 계정으로 세 작업을 확인했다(질문 5초, 요약 11초, 문제 31초).
- Google 로그인은 시스템 브라우저에서 진행한다. Google은 앱에 내장된 창의 로그인과 패스키를 막기 때문이다. 웹은 앱에서 시작한 로그인에 `desktop=1`을 붙이고, `/auth/callback`은 이때 코드를 교환하지 않고 `archcampus://auth/callback?code=…`로 앱에 넘긴다. 앱은 그 코드를 자기 창에서 `/auth/callback`으로 열어 교환을 마친다. PKCE 검증값 쿠키가 앱 창에만 있어서, 다른 프로그램이 코드를 가로채도 쓸 수 없다([deep-link.cjs](../desktop/src/deep-link.cjs)).
- 앱 창은 arch-campus 주소와 Supabase 화면만 열고, 다른 사이트 링크는 기본 브라우저로 보낸다. 카메라·마이크 같은 권한 요청은 모두 거절한다.
- 앱 창의 `window.archDesktop`는 모든 페이지에 노출되지만, 메인 프로세스가 호출한 페이지 주소를 확인해 arch-campus 주소(운영·archcampus.kr, 개발판은 localhost:3000 추가)의 최상위 화면만 받는다.

## 개발·빌드

```bash
cd desktop
npm install
npm test                 # 실행기 단위 테스트 (가짜 claude 사용)
npm run test:app         # 실제 Electron 앱으로 브리지 확인 (Linux는 xvfb-run -a 앞에 붙임)
npm run smoke            # 내 PC의 실제 Claude Code로 1회 호출 (내 요금제 소량 사용)
npm run dev              # 로컬 웹(localhost:3000)을 여는 개발판
npm run dist:mac         # .dmg (Mac에서, electron-builder는 npx로 그때 받음)
npm run dist:win         # 설치 파일 (Windows에서 또는 CI)
```

## 설치 파일 배포

GitHub Actions의 **Desktop release** 워크플로([desktop-release.yml](../.github/workflows/desktop-release.yml))를 버전(예: `0.1.0`)을 넣어 실행하면 Mac(arm64·x64 `.dmg`)과 Windows(x64 설치 `.exe`)를 빌드해 `desktop-v<버전>` 릴리스로 올린다. 파일 이름이 고정이라 최신 버전 주소가 바뀌지 않는다.

- Mac (Apple Silicon): `https://github.com/0625yt/arch-campus/releases/latest/download/arch-campus-mac-arm64.pkg` (dmg도 있음)
- Mac (Intel): `https://github.com/0625yt/arch-campus/releases/latest/download/arch-campus-mac-x64.pkg` (dmg도 있음)
- Windows: `https://github.com/0625yt/arch-campus/releases/latest/download/arch-campus-windows-x64.exe`

아직 Apple·Windows 코드 서명을 하지 않았다. Mac 앱은 앱 전체를 임시(ad-hoc) 서명해서 "손상된 앱"으로 막히지 않고 "확인되지 않은 개발자" 경고가 뜬다. Windows는 "Windows의 PC 보호" 창에서 "추가 정보 → 실행"을 눌러야 하고, Mac은 처음 열 때 막히면 시스템 설정 > 개인정보 보호 및 보안에서 "그래도 열기"를 눌러야 한다.

설치 파일을 올린 뒤 웹 환경변수 `NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL`에 주소를 넣으면 브라우저 설정 화면의 "앱 받기" 버튼이 열린다.

## 설치와 첫 실행

- Mac은 단계형 설치 프로그램 `arch-campus-mac-<arch>.pkg`(소개 → 설치 → 요약, 한국어 안내는 [desktop/build](../desktop/build/))를 기본 배포 파일로 쓴다. 설치 위치는 /Applications 고정, 끝나면 postinstall이 앱 소유자를 설치한 사람으로 바꾸고(자동 업데이트가 교체할 수 있게) 앱을 연다. dmg는 자동 업데이트용으로 계속 만든다.
- Windows NSIS는 단계형(설치 위치 선택, 진행, 완료 후 실행), 사용자 단위 설치라 관리자 권한이 필요 없다.
- 첫 실행 때 설정 도우미([src/onboarding](../desktop/src/onboarding/))가 뜬다: 환영 → 마이크 → 알림 → 내 PC의 AI(+로그인 시 자동 실행) → 완료. 앱 메뉴 "설정 도우미…"로 다시 연다.
- 권한은 실제로 쓰는 것만: 마이크(강의 녹음)와 알림, arch-campus 페이지에만. 카메라·화면·위치는 계속 거부. 마이크는 먼저 OS의 허용 창을 띄우고, 거부했을 때만 시스템 설정의 해당 화면을 연다.
- 서명 전이라 설치 파일을 처음 열 때의 macOS·SmartScreen 경고는 앱이 뜨기 전이라 앱이 대신할 수 없다. 다운로드 페이지에서 안내한다.
- 앱 안에서는 웹 푸시(아침 알림 등)가 동작하지 않는다(Electron에 푸시 서비스가 없음). 앱 알림이 필요하면 나중에 앱이 직접 알림을 띄우는 방식으로 따로 붙인다.

## 자동 업데이트 ([updater.cjs](../desktop/src/updater.cjs))

- 웹 화면 수정은 운영 배포 즉시 앱에도 보인다(앱 창이 archcampus.kr을 연다). 앱 껍데기(desktop/)를 바꿨을 때만 새 버전이 필요하다.
- 릴리스 워크플로가 설치 파일과 함께 `update.json`(버전, 파일별 주소·SHA-512·크기)을 올린다. 앱은 켠 뒤 10초, 그 뒤 6시간마다 `releases/latest/download/update.json`을 확인한다.
- 새 버전이면 설치 파일을 내려받아 크기·SHA-512를 확인한 뒤 "새 버전이 준비됐어요"를 띄운다. "지금 업데이트"는 바로 재시작, "나중에"는 앱을 끌 때 설치.
- Mac: electron-updater(Squirrel)는 Developer ID 서명이 없으면 거부해서 직접 구현했다. dmg를 마운트해 앱을 복사하고 `codesign --verify`와 번들 ID·버전을 확인한 뒤, 앱이 꺼지면 작은 스크립트가 교체·재실행한다(실패하면 기존 앱 복구). 앱이 응용 프로그램 폴더 밖(dmg에서 바로 실행, 쓰기 불가 위치)이면 새 설치 파일 받기 안내만 띄운다.
- Windows: 받은 NSIS 설치 파일을 `--updated /S --force-run`으로 조용히 실행한다.
- 업데이트는 이 기능이 들어간 0.1.3부터 동작한다. 0.1.2 이하는 한 번 직접 새로 설치해야 한다.

## 강의자료 PDF를 내 Claude로 읽기 (2026-12-11)

설치형 앱에서 강의자료 PDF를 올릴 때 "만들 AI"가 내 Claude이고 Claude Code가 로그인돼 있으면(arch AI·ChatGPT·Gemini를 골랐거나 기출이면 서버가 읽는다), 서버 OCR 대신 학생 PC의 Claude가 PDF를 읽는다(서버 원가 절감. 원가 계산은 `docs/research/2026-12-11-plan-cost.md`, PR #57).

- 웹([desktop-pdf-read.ts](../src/lib/desktop-pdf-read.ts))이 `archDesktop.capabilities`에 `read-pdf`가 있는지 보고, 쪽수를 세어(60쪽까지) 각 쪽을 브라우저 pdf.js로 긴 변 768px JPEG로 만들고 빈 여백을 잘라낸 뒤([desktop-pdf-render.ts](../src/lib/desktop-pdf-render.ts)) 10장씩 `ai.readPdf({pages, model: "haiku"})`를 부른다. 답에서 통째로 빠진 쪽은 Haiku에게 한 번 더 맡긴다. 그래도 헤더가 없거나 두 번 나왔거나 `[unreadable]`이 있거나, 글자층의 세 자리 이상 숫자가 다른 숫자로 바뀌었거나(예: 925를 9250으로), PDF 글자층(무료)과 비교해 서로 다른 한글 음절의 90% 미만이나 두 글자 이상 한국어 낱말의 85% 미만만 옮겨진 쪽은 Sonnet으로 한 번 더 읽는다. 4쪽 이상 자료에서 절반 넘는 쪽이 글자층과 어긋나면 글자층 쪽이 이상한 것으로 보고 Haiku 결과를 그대로 쓴다(서버가 빠진 원문을 덧붙인다). Sonnet이 그 쪽을 빠뜨리면 Haiku 결과를 쓰고, 헤더가 빠진 쪽이 끝까지 남으면 서버로 넘긴다. 앱은 모델을 `haiku`·`sonnet`만 받는다. 업로드 전에 읽으므로 중간에 창을 닫아도 반쯤 등록된 자료가 남지 않는다.
- 왜 Haiku인가(2026-12-11 Mac 실측, 이산수학 PDF, API 요금 환산): Haiku+768px는 1쪽 0.39원(슬라이드, 여백 자르기)·0.92원(스캔 교재)·1.0원(답안지)으로 Sonnet+768px(7.7·13.5·17.3원)의 15~20분의 1이고, Sonnet 결과와 유사도 0.96~0.98(Sonnet끼리 두 번 돌려도 0.987), 계산·답·수식 내용이 같았다. 차이는 대부분 표기법($K_7$ 대 K7). 20쪽씩 묶으면 품질이 떨어졌고(0.945), 무료 OCR(macOS Vision)만으로는 수식이 깨졌고(0.79~0.91), 무료 OCR 글자를 같이 주거나 틀린 줄만 고치게 하면 오히려 비싸거나 나빠졌다. 구독 사용량이 같은 비율로 줄어드는지는 아직 재지 않았다.
- 왜 이미지인가(2026-12-11 Mac 실측, Sonnet, 이산수학 PDF): 1쪽 비용이 PDF 10쪽씩 15.4원(슬라이드)·21.4원(스캔 교재)에서 768px 이미지+짧은 규칙 7.7원·13.5원으로 줄었다(글자 98.9% 일치). PDF 20쪽씩은 6~12% 절감에 그쳤고, 글자층만 뽑기(마크다운)는 스캔본·수식·그림에서 못 썼고, 뽑은 글자를 AI로 정리하면 오히려 비쌌다. 비용 대부분이 출력이라 그림은 한 줄 설명, 반복 머리말·꼬리말은 뺀다. 서버는 받은 글에 PDF 글자층 단어가 90% 이상 들어 있으면 `[원문 텍스트 보강]`을 붙이지 않는다(머리말·쪽 번호를 뺀 만큼 중복이 붙지 않게, [pdf.ts](../src/lib/parsers/pdf.ts) `nativeTextCovered`). 또 Claude에게 PDF 쪽 범위(`pages`)를 주면 poppler의 pdftoppm이 필요해 대부분의 학생 PC에서 실패한다(오류 표시 없이 "읽지 못했다"고 답함).
- 앱([claude-runner.cjs](../desktop/src/claude-runner.cjs) `runPdfRead`)은 빈 임시 폴더에 `page-N.jpg`만 두고 `--tools Read --permission-mode dontAsk`로 실행한다. 작업 폴더 안 읽기는 승인이 필요 없고 밖은 승인이 필요한데, dontAsk가 승인을 모두 거절하므로 그 이미지 말고는 읽을 수 없다. `--allowedTools Read`는 넣지 않는다(경로 없는 허용 규칙은 모든 경로 읽기를 승인한다). JPEG가 아니거나 4MB를 넘는 이미지, 잘못된 쪽 번호는 실행 전에 거절한다.
- 서버([pdf.ts](../src/lib/parsers/pdf.ts) `acceptLocalTranscript`)는 1쪽부터 마지막 쪽까지 빠짐없이, 순서대로, 내용이 있고, 읽기 실패 표시가 없을 때만 쓴다. 하나라도 어긋나면 지금처럼 서버 OCR로 읽는다. 받아들인 경우에도 PDF 자체 글자 중 빠진 부분은 덧붙인다.
- 어떤 실패든(로그인 안 됨, 한도, 시간 초과, 61쪽 이상) 학생에게는 오류 없이 서버가 읽는다.
- 옛 앱(0.1.7 이하)은 `capabilities`에 `read-pdf`가 없어 그대로 서버가 읽는다. 0.1.8부터 동작한다.
- 아이패드·휴대폰은 Claude Code를 설치할 수 없어 서버가 읽는다. 같은 계정의 PC 앱이 켜져 있으면 그 PC가 대신 읽는 중계는 2단계로 검토한다.

## 버전 0.1.8 (2027-01-02 게시)

- 0.1.7 이후 바뀐 것: 강의자료 PDF를 내 Claude로 읽기(#58), Windows 삭제 때 `archcampus://` 등록 정리(#59), 앱 아이콘(그동안 Electron 기본 아이콘이었음, `scripts/pal/pal-icons.mjs`가 만든다).
- 강의자료 PDF(교수 저작물)가 학생 본인의 Claude 계정으로 전달되는 것은 법무 확인 전이며, 사용자 결정으로 켜서 게시했다.
- PDF 읽기를 끄려면 웹 `canReadPdfWithDesktopAi()`([desktop-pdf-read.ts](../src/lib/desktop-pdf-read.ts))가 `false`를 돌려주게 해 웹만 배포한다. 그러면 서버가 읽고, 앱 새 버전은 필요 없다.
- 게시 전 Windows 점검 통과: 0.1.7 설치, 새 빌드로 업데이트, 실행, 삭제.
- 12월 28일 실제 확인(Mac, 만든 한국어 자료): 글자층 없는 스캔 모양 5쪽은 12초에 글·수식·표 3개가 원본과 같았고, 40쪽 글 PDF는 101초에 39쪽이 같았다. 한 쪽은 숫자를 잘못 옮겼고(925를 9250으로) 한 번은 9쪽을 빠뜨려, 위 숫자 대조와 Haiku 재요청을 넣었다. `dist:mac` 빌드도 통과했다. 설치된 앱 화면에서 누르는 전체 과정과 Windows는 아직이다.

## 출시 전 남은 일

- Windows 실기기 확인: `claude.cmd`(npm 설치)일 때 실행·취소·시간 초과가 맞게 동작하는지.

- 사업자등록 → Anthropic Commercial Terms 동의(Console 조직).
- 코드 서명: Mac은 Apple Developer ID 서명·공증, Windows는 코드 서명 인증서. 서명 없이 배포하면 설치 때 경고가 뜬다.
- 서명 후에는 자동 업데이트를 electron-updater로 바꿀지 다시 판단.
- 결과 저장: 자료 화면의 요약·일반 문제·질문과 업로드 뒤 첫 요약은 내 AI로 만들고 계정에 저장한다([아래](#내-ai-결과-저장)). 설정 화면의 붙여 넣기 칸 결과만 저장하지 않는다.
- 실기기에서 `ai.generate`로 세 AI를 끝까지 돌려 보기, 긴 요약의 출력 길이 확인.
- [운영 랜딩](https://archcampus.kr/)의 설치 링크와 첫 실행 안내를 따라 Mac·Windows에서 실제 설치와 첫 실행을 확인한다.

## 내 AI 결과 저장

`archDesktop.capabilities`에 `generate`가 있는 앱에서만 동작한다. 이전 앱에는 업데이트 안내가 보인다.

1. 화면이 `/api/own-ai/{summary,quiz,chat}`에 요청과 지금까지 받은 답(`outputs`)을 보낸다.
2. 서버는 아직 필요한 프롬프트 목록을 돌려주거나, 답을 검사하고 저장한 뒤 `done: true`를 준다. 중간 상태는 서버에 두지 않는다.
3. 앱은 프롬프트를 `ai.generate`로 하나씩 실행한다([tasks.ts](../src/lib/own-ai/tasks.ts)). 다른 화면으로 가도 이어지고, 앱을 끄거나 새로 고치면 멈춘다. 한도에 걸려 멈추면 받은 답을 그대로 두고 이어서 한다.

- 이 경로에서는 유료 모델을 부르지 않는다. AI 한도·월 예산·`jobs` 행을 쓰지 않고, 분당 60회 일반 제한만 적용한다. 모델 이름은 `own:claude|codex|gemini`, 비용은 0원으로 남긴다.
- 검사: 요약은 형식과 원문 인용을 확인한다(서버 요약에 있는 AI 내용 검수와 자료 분류는 없다). 문제는 인용·구조·중복 검사 뒤 내 AI가 정답을 한 번 더 확인하고, 통과한 문제만 저장한다. 요청보다 적으면 화면에 개수를 알린다.
- 업로드: 파일 읽기는 서버가 하고(`ownAiSummary: true`), 읽기가 끝나면 앱이 요약을 만든다. 업로드 개수 한도는 그대로 적용된다.
- arch AI로 남는 기능: 핵심 요약, 시험지 형식, 기출 가져오기, 총정리, 과제·발표 도우미, 서술형 채점, 녹음.
- 프롬프트 전문이 학생 PC로 내려간다. 비밀 값은 넣지 않는다.
- 결과는 학생이 자기 계정에만 저장한다. 앱이 보낸 답이 진짜 그 AI의 답인지는 서버가 증명할 수 없다.
