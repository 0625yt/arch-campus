# arch-campus mobile (Capacitor 9)

iOS·Android 껍데기 앱. 운영 웹앱(`https://archcampus.kr/dashboard`)을 WebView로 열고, 홈 화면 위젯과 구글 로그인 핸드오프만 네이티브로 처리한다. 자세한 설명: [docs/MOBILE-APP.md](../docs/MOBILE-APP.md).

```bash
npm install
npx cap sync                          # Node 24+ 필요
cd android && ./gradlew assembleDebug # JDK 21 + Android SDK
npx cap open ios                      # Mac, Xcode. 위젯 타깃 추가 절차는 docs/MOBILE-APP.md "Mac에서 할 일"
```

- `ios/`, `android/`: 생성된 네이티브 프로젝트 + 직접 쓴 파일(`ArchShellPlugin`, `ArchWidgetPlugin`, `ArchLinks`, 위젯 provider).
- `ios-widget/`: WidgetKit 확장 소스(Xcode 타깃은 Mac에서 추가).
- `www/`: Capacitor 대체 페이지(오프라인 안내).
