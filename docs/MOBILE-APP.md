# 모바일 앱

## 웹 쪽 연결

네이티브 앱(`mobile/`, Capacitor)이 이 사이트를 WebView로 띄우고, 홈 화면 위젯 데이터와 구글 로그인만 웹이 거든다.

### 위젯 스냅샷 API

- `GET /api/widget/snapshot` — 세션 인증(`tryGetOwnerId`). 로그아웃 상태는 401 JSON, DB 읽기 실패는 503(빈 스냅샷을 주지 않는다). 항상 `cache-control: private, no-store`.
- 응답은 v1 스냅샷이다: `version`, `generatedAt`, `dateKey`(KST), `termLabel`, `classes`(현재 학기 정규 수업만, 최대 60), `reviewDue`("오늘 복습" 화면과 같은 `loadDailyReview`의 `total`: 어제 틀린 문제, 비슷한 새 문제, 기한이 된 기억 카드), `reviewQuestion`(오늘 복습의 첫 문제: `topic`과 줄인 문제 글 `text`, 최대 90자. 보기·정답·해설은 절대 담지 않는다. 풀 문제가 없으면 `null`), `deadlines`(수업 제외, 14일 안, 가까운 순 최대 3), `exam`(60일 안 가장 가까운 시험).
- id·토큰·자료 본문은 담지 않는다. 변환은 순수 함수 `src/lib/widget-snapshot.ts`의 `buildWidgetSnapshot`, 학기는 대시보드와 같은 `inferAcademicTerm`으로 고른다.
- 종일 일정은 그날(KST) 23:59 마감으로 센다.
- `reviewQuestion`은 v1에 나중에 더한 선택 필드다. 예전 앱은 모르는 키라 무시하고, 새 위젯은 없으면 문제 글 없이 숫자만 보인다. 문제를 못 읽어도(퀴즈 삭제 등) 스냅샷은 그대로 주고 `reviewQuestion`만 `null`이다.

### 동기화 컴포넌트

- `src/lib/native-shell.ts`: `getNativeShell()`(`window.Capacitor.isNativePlatform()`), `getArchWidget()`(`Capacitor.Plugins.ArchWidget`), `clearNativeWidget()`.
- `src/components/native-widget-sync.tsx`는 대시보드 레이아웃에 한 번 붙는다. 앱 안에서만 동작하고, 마운트·`visibilitychange`(visible) 때 최대 5분에 한 번, 그리고 복습 화면(`/dashboard/review…`)에서 다른 화면으로 나갈 때는 바로 스냅샷을 받아 `ArchWidget.save({ snapshot })`을 부른다. 401이면 `ArchWidget.clear()`. 오류는 조용히 넘긴다.
- 로그아웃 경로(상단 메뉴, 전체 로그아웃, 계정 삭제, 동의 거부, MFA 화면)에서도 `clear()`를 부른다.

### 구글 로그인(시스템 브라우저 핸드오프)

구글은 임베디드 WebView 로그인을 막는다. 데스크톱 앱과 같은 방식을 쓴다.

1. 로그인 화면(`login-panel.tsx`)은 앱 안(데스크톱 브리지 또는 네이티브 셸)이면 콜백 주소에 `desktop=1`을 붙인다.
2. 네이티브는 `signInWithOAuth`가 만든 구글 주소로 WebView가 이동하려는 것을 가로채 시스템 브라우저(SFSafariViewController / Custom Tabs)로 연다.
3. 구글 인증 뒤 `/auth/callback?code=...&desktop=1`은 코드를 교환하지 않고 `archcampus://auth/callback?code=...&next=...`로 넘긴다. `next`는 `safeAuthRedirect`로 검증한다.
4. 네이티브는 딥링크를 받으면 WebView에서 `https://archcampus.kr/auth/callback?code=<code>&next=<next>`를 연다(`desktop` 파라미터 없이). PKCE verifier 쿠키가 WebView에 있어 여기서 세션 교환이 끝난다.

## 앱 구조

2026-12-10 시제품. 코드는 [mobile/](../mobile/)에 있고 루트와 따로 `package.json`·lockfile을 가진 별도 패키지다(desktop/과 같은 방식). 루트 Biome·knip·tsc는 `mobile/`을 보지 않는다.

- Capacitor 9(`@capacitor/core·cli·ios·android` 9.1.1, `@capacitor/app`, `@capacitor/browser`). appId `kr.archcampus.app`, 앱 이름 `arch-campus`.
- `capacitor.config.json`의 `server.url`이 `https://archcampus.kr/dashboard`다. 화면·데이터·로그인은 웹과 같고, 웹 배포가 곧 앱 업데이트다. 껍데기(`mobile/`)를 바꿨을 때만 새 앱 빌드가 필요하다. `allowNavigation`은 `archcampus.kr`, `*.archcampus.kr`, `*.supabase.co`.
- `mobile/www/index.html`은 Capacitor가 요구하는 대체 페이지(오프라인 안내, 한국어)다.
- 네이티브 코드(JS 주입 없이 동작):
  - 로그인 가로채기: WebView가 `accounts.google.com` 또는 `*.supabase.co/auth/v1/authorize`로 이동하려 하면 취소하고 시스템 브라우저로 연다. iOS는 `ASWebAuthenticationSession`([ArchShellPlugin.swift](../mobile/ios/App/App/ArchShellPlugin.swift), Capacitor가 모든 플러그인의 `shouldOverrideLoad`를 먼저 부르는 확장점 사용), Android는 Custom Tabs([ArchWebViewClient.java](../mobile/android/app/src/main/java/kr/archcampus/app/ArchWebViewClient.java), `BridgeWebViewClient` 교체).
  - 딥링크: `archcampus://auth/callback?code=..&next=..`는 `https://archcampus.kr/auth/callback?code=..&next=..`로, `archcampus://open/<경로>`(위젯 탭)는 `https://archcampus.kr/<경로>`로 WebView에서 연다. 코드 형식과 `next`는 desktop/src/deep-link.cjs와 같은 규칙으로 검증하고, 같은 출처의 상대 경로가 아니면 `/dashboard`로 바꾼다. 변환 함수는 `ArchLinks.swift`·`ArchLinks.java`.
  - 로컬 플러그인 등록: iOS는 `ArchBridgeViewController.capacitorDidLoad()`에서 `registerPluginInstance`, Android는 `MainActivity.onCreate`에서 `registerPlugin`.
- Info.plist에 `NSMicrophoneUsageDescription`(강의 녹음용)과 `archcampus` URL 스킴, AndroidManifest에 `RECORD_AUDIO`와 `archcampus` 스킴 intent-filter가 들어 있다.
- 아이콘·스플래시는 Capacitor 기본 이미지 그대로다(출시 전 교체).

## 위젯

웹이 `GET /api/widget/snapshot`으로 받은 v1 스냅샷(JSON 문자열)을 `ArchWidget.save({ snapshot })`로 넘기고, 로그아웃·401에서는 `ArchWidget.clear()`를 부른다(위 "웹 쪽 연결").

- 저장 위치: iOS는 App Group `group.kr.archcampus.app`의 UserDefaults 키 `widgetSnapshot`, Android는 SharedPreferences `arch_widget`의 키 `snapshot`. 저장하면 각각 `WidgetCenter.reloadAllTimelines()`와 AppWidget 갱신을 부른다. 64KB 넘거나 JSON 객체가 아니면 거부한다.
- "지금·다음 수업"은 위젯이 `classes`와 기기 시계(Asia/Seoul)로 직접 계산한다. 앱을 열지 않아도 한 주 내내 맞는다. 오늘 수업이 끝났으면 다음 수업일(내일·요일)을 보여준다. `reviewDue`는 `dateKey`가 오늘(KST)일 때만 보이고 아니면 "앱을 열어 새로고침". D-day는 `exam.date`와 오늘의 차이(`D-3`, `D-day`). 스냅샷이 없으면 "앱을 열어 시간표를 불러오세요".
- 디자인(docs/design/SOFT-MOTION.md): 흰 바탕과 글자, 상태 글자만 로고 파랑 #3a69e4(흰 바탕 대비 4.86:1, 어두운 화면은 #8FB0FF). 그림은 "오늘 복습"의 점토 블록 하나뿐이다(`public/clay/blue-due`: 남았을 때, `blue-4`: 다 했을 때). 점, 왼쪽 세로 색 막대, 가운뎃점 메타는 쓰지 않는다. 수업명은 2줄까지.
- iOS([ios-widget/](../mobile/ios-widget/ArchWidget/))는 위젯 두 개를 한 번들(`ArchWidgetBundle`)로 낸다. 타임라인 항목은 오늘의 수업 시작·종료 시각과 자정에 만들고, 자정 뒤 새로 받는다.
  - "수업과 마감"(kind `ArchWidget`, 이미 놓인 위젯이 살도록 그대로): systemSmall(수업+강의실), systemMedium(수업 + 오늘 복습 + 가까운 시험 D-day 또는 마감), accessoryRectangular(잠금 화면: 다음 수업 또는 D-day). 탭하면 `archcampus://open/dashboard`.
  - "오늘 복습"(kind `ArchReviewWidget`): systemSmall(점토 블록 + 남은 수 + 주제), systemMedium(점토 블록 + 남은 수 + 첫 문제 3줄), 잠금 화면 accessoryRectangular("오늘 복습 N문제" + 첫 문제 2줄), accessoryCircular(남은 수), accessoryInline. 탭하면 `archcampus://open/dashboard/review/today`로 바로 푼다. 잠금 화면에서도 문제 글이 보이는 것은 의도다(홈 화면 medium만 `privacySensitive`). 다 했으면 "오늘 복습을 다 했어요", 스냅샷이 다른 날이면 "앱을 열어 새로고침".
- Android(`ArchWidgetSmallProvider` 2x2, `ArchWidgetMediumProvider` 4x2, `ArchWidgetReviewProvider` 2x2 "오늘 복습": 점토 블록 + 남은 수 + 첫 문제 3줄, 탭하면 복습 화면. RemoteViews). Android 폰에는 잠금 화면 위젯이 없어서 홈 화면 위젯만 있다. 갱신: 스냅샷 저장 때, `updatePeriodMillis` 30분마다, 그리고 다음 수업 경계(시작·종료·자정)에 `AlarmManager.set`(비정확 알람)으로 갱신한다. 한계: 절전(Doze) 중에는 경계 알람이 몇 분 늦을 수 있고, 30분 주기가 안전망이다. 정확 알람 권한(`SCHEDULE_EXACT_ALARM`)은 심사 부담이라 일부러 쓰지 않았다. 재부팅 직후에는 다음 갱신(최대 30분)까지 이전 화면이 남는다.

## 빌드·배포

```bash
cd mobile
npm install
npx cap sync            # www + 플러그인을 android/ios에 반영
```

- Capacitor CLI 9는 Node 24 이상이 필요하다(`npx cap ...`가 "requires NodeJS >=24"로 멈추면 Node를 올린다).
- Android: JDK 21 + Android SDK(compileSdk 37)가 필요하다. `cd mobile/android && ./gradlew assembleDebug` → `app/build/outputs/apk/debug/app-debug.apk`. 릴리스는 Android Studio에서 서명 키로 `bundleRelease`(AAB)를 만들어 Play Console에 올린다. 키스토어는 저장소에 넣지 않는다.
- 이 저장소의 Linux 컨테이너에서는 `dl.google.com`이 네트워크 정책으로 막혀 Android SDK를 받지 못해 Android 빌드는 확인하지 못했다. 처음 빌드할 때 Java 컴파일 오류가 나올 수 있으니 Android Studio에서 먼저 한 번 빌드한다.
- 웹을 바꿔도 앱 재빌드는 필요 없다. 새 앱 빌드가 필요한 경우: `mobile/` 코드, Capacitor 버전, 권한·URL 스킴 변경.
- `cap sync`가 만드는 `ios/App/App/public`, `ios/App/App/capacitor.config.json`, `android/.../assets/public`은 git에서 제외했다. 새로 받았으면 `npx cap sync`를 먼저 돌린다.

## Mac에서 할 일

iOS 프로젝트(`mobile/ios/App`)는 Capacitor 9 기본인 SwiftUI 앱 + Swift Package Manager(CocoaPods 없음)다. 앱 쪽 Swift 파일 4개와 `App.entitlements`는 `project.pbxproj`에 이미 등록했다. 아직 못 한 것은 위젯 확장 타깃이다(Linux에서 pbxproj를 안전하게 편집할 수 없어 소스만 `mobile/ios-widget/`에 둠). Xcode 15 이상에서:

1. `cd mobile && npm install && npx cap sync ios && npx cap open ios`
2. App 타깃 > Signing & Capabilities: Team 선택, 번들 ID `kr.archcampus.app` 확인. `+ Capability` > App Groups > `group.kr.archcampus.app` 체크(entitlements 파일은 연결돼 있음).
3. File > New > Target > Widget Extension. 이름 `ArchWidget`, "Include Live Activity"·"Include Configuration App Intent" 해제, 번들 ID `kr.archcampus.app.ArchWidget`, Embed in Application `App`. Deployment Target은 iOS 16.0.
4. 생성된 `ArchWidget.swift`·`ArchWidgetBundle.swift`·`ArchWidgetLiveActivity.swift` 등 템플릿 소스를 지우고(Move to Trash), `mobile/ios-widget/ArchWidget/`의 `ArchSnapshot.swift`, `ArchWidget.swift`를 타깃 `ArchWidget`에 추가(Copy 해제, Target Membership은 위젯만).
5. 위젯 타깃에서도 App Groups > `group.kr.archcampus.app` 추가(또는 `ArchWidget.entitlements`를 Build Settings의 Code Signing Entitlements로 지정).
6. 실기기에서 실행해 확인: 로그인 → 홈 화면 길게 눌러 위젯 추가(small·medium), 잠금 화면 위젯 추가. 로그인 화면에서 구글 로그인이 시스템 시트로 열리고 앱으로 돌아오는지, 위젯 탭이 `/dashboard`를 여는지 본다. 첫 빌드에서 Swift 컴파일 오류가 날 수 있다(Linux에서 컴파일하지 못함).
7. Apple Developer 계정에서 App ID `kr.archcampus.app`과 `.ArchWidget`, App Group을 만들고 TestFlight로 올린다.

## 앱 심사 주의(App Store 4.2·인앱결제)

- **4.2 최소 기능**: 웹사이트를 그대로 감싼 앱은 반려되기 쉽다. 네이티브 기능(홈·잠금 화면 위젯, 시스템 로그인 시트, 마이크 녹음, 딥링크)을 심사 메모에 적고, 위젯이 실제로 동작하는 화면 영상을 첨부한다. 가능하면 푸시 알림, 공유 시트 연동 등 네이티브 기능을 더 붙인다.
- **인앱결제(3.1.1)**: 앱 안에서 디지털 구독·기능을 파는 경우 Apple·Google 인앱결제를 써야 한다. 결제 화면이 생기기 전에 정책을 정하고, 지금처럼 결제가 없으면 앱 안에 외부 결제 링크·가격 안내를 두지 않는다.
- **로그인(4.8)**: 구글 로그인만 제공하면 동등한 개인정보 보호 로그인(Apple로 로그인 등)을 요구받을 수 있다. 이메일 로그인이 있으면 대체로 충족되는지 심사 전에 확인한다.
- **계정 삭제(5.1.1)**: 앱 안에서 계정 삭제를 시작할 수 있어야 한다(웹 설정에 있음, 심사 메모에 위치 기재).
- **UGC·신고(1.2)**: 사용자가 올리는 자료가 있으면 신고·차단 수단이 필요하다(웹의 신고 기능 위치 기재).
- **AI 표시**: CLAUDE.md §4의 AI 초안 워터마크·약관 문구가 앱에서도 그대로 보이는지 확인한다. 개인정보 처리 항목(마이크 녹음, 위젯 스냅샷은 기기 안에만 저장)을 App Privacy 설문과 개인정보처리방침에 맞춘다.
- **푸시 알림 미구현**: 웹 푸시는 iOS WKWebView에서 동작하지 않는다. 아침 알림 등을 앱에서 받으려면 `@capacitor/push-notifications`(APNs/FCM)와 서버 쪽 토큰 저장·발송이 따로 필요하다.
- Android는 Play 정책상 WebView 래퍼도 허용되지만, 마이크·위젯 등 사용 목적을 데이터 안전 섹션에 적는다.

## 알려진 동작

- 앱 창은 archcampus.kr만 연다(`allowNavigation`). 그 밖의 주소(Supabase 저장소의 서명 URL 다운로드 등)로 화면 전체가 이동하면 시스템 브라우저에서 열린다. 앱 안에서 보여야 하는 파일은 같은 주소의 경로로 제공한다. `*.supabase.co` 전체를 허용하면 그 도메인의 페이지가 앱 기능(위젯 저장 등)을 부를 수 있어서 넣지 않는다.
- 위젯 마감은 여러 날짜에 걸친 종일 일정을 첫날 기준으로만 센다.
