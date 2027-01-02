# 외부 캘린더 연동

## 구독 주소로 연결

2026-12-05 점검에서 연결 DB에 `0046_calendar_subscriptions.sql` 적용 이력을 확인했다. 새 환경은 마이그레이션과 앱 배포가 필요하다. Google과 Apple이 앱의 구독 피드를 HTTPS로 가져가는 실제 왕복은 별도로 확인한다.

1. arch의 **일정 → 가져오기·연동 → Google·Apple 캘린더에 연결**에서 **구독 주소 만들기**를 누르고 주소를 복사한다.
2. **Google Calendar**는 컴퓨터에서 **다른 캘린더 옆 + → URL로 추가**에 주소를 붙여 넣는다. [Google Calendar 도움말](https://support.google.com/calendar/answer/37100?co=GENIE.Platform%3DDesktop)
3. **Apple 캘린더**는 iPhone 또는 iPad의 **캘린더 → 캘린더 추가 → 구독 캘린더 추가**에 주소를 붙여 넣는다. [Apple 캘린더 구독 안내](https://support.apple.com/en-mide/guide/iphone/-iph3d1110d4/ios)

구독은 arch의 확정 일정을 읽기 전용으로 표시한다. 외부 서비스가 피드를 새로 가져올 때 변경이 반영된다. 주소를 가진 사람은 일정 제목과 시간을 볼 수 있으므로 수신할 캘린더에만 입력한다. 주소는 발급 화면에서 복사하고, 필요하면 arch에서 새 주소를 발급하거나 해제한다. 외부 서비스가 이미 가져간 일정은 해당 서비스에서 구독을 제거한다.

한 번만 가져오려면 같은 메뉴의 **일정 파일 내려받기 (.ics)**를 선택한다.

## Google 양방향 연동을 추가할 때

1. Google Cloud 프로젝트에서 Calendar API를 활성화하고 OAuth 동의 화면, 테스트 사용자, 웹 OAuth 클라이언트와 콜백 URI를 등록한다. 전용 보조 캘린더에만 쓰는 경우 권한 범위는 `calendar.app.created`부터 검토한다. [Google Calendar API 권한](https://developers.google.com/workspace/calendar/api/auth)
2. 서버에서 사용자 세션과 OAuth `state`를 확인한 뒤 코드를 교환한다. 사용자별 refresh token을 암호화하여 서버에서 보관하고 연결 해제 시 폐기한다. [Google 웹 서버 OAuth](https://developers.google.com/identity/protocols/oauth2/web-server)
3. arch 이벤트 ID와 Google 이벤트 ID를 매핑하고 신규·수정·삭제, 같은 항목의 동시 수정, 재시도와 중복을 검사한다. Google에서 바뀐 일정은 증분 동기화 토큰으로 조회하고 토큰이 만료되면 전체 범위를 다시 동기화한다. [Google Calendar 증분 동기화](https://developers.google.com/workspace/calendar/api/guides/sync)

## 대학 학사 일정

가입 후 학교 검색은 한국대학교육협의회의 [전국대학및전문대학정보표준데이터](https://www.data.go.kr/data/15107736/standard.do)를 사용한다. 학교명과 지역·본분교가 같은 행을 합치고 대학원 행은 제외한다. 2026-11-18 도입 당시 442개 학교·캠퍼스가 조회됐다. 신규 학교는 등록 전에 이름을 직접 입력할 수 있고 기존 계정은 캘린더에서 학교를 연결하거나 변경할 수 있다.

2026학년도 첫 등록 범위는 서울대, 연세대 서울캠퍼스, 고려대 서울캠퍼스, 성균관대, 경북대, 부산대, 전남대 본교, 건국대 글로컬캠퍼스, 이화여대, 경희대, 삼육대의 공식 게시 일정 712건이다. 연세대는 2학기, 부산대는 조회 당일의 공개 일정 목록, 건국대 글로컬은 학교 홈페이지의 주요 일정이다. 삼육대는 [공식 학사주요일정](https://www.syu.ac.kr/academic/major-schedule/?c=2026)의 2026년 3월부터 2027년 2월까지 83건이다. 일정 상세에 학교 원문 링크를 표시한다. 미연동 학교는 캘린더에서 연결 준비 중으로 표시한다.

[나이스 학사 일정](https://www.data.go.kr/data/15137088/openapi.do)은 대학 목록의 일정 공급원으로 쓰지 않는다. 대학 학사 일정은 학교별 HTML 구조와 게시 기간이 다르므로, 아래 수집기에서 날짜와 캠퍼스를 검증한 출처를 연결한다. 학사 일정은 학교 공용 데이터로 저장하고 해당 학교를 선택한 계정에서 읽는다. 캘린더의 ‘내 일정’, ‘시간표’, ‘학사 일정’은 서로 독립적으로 조합할 수 있다.

2027학년도(2027-01-02 확인): 삼육대 83건, 이화여대 59건, 성균관대 88건, 경북대 100건을 공식 게시 원문에서 받았다. 연세대·경희대는 아직 2026학년도만 게시했다. 서울대·고려대·전남대는 자동 접속을 막아 확인하지 못했다. 클라우드와 Mac VM은 학교 사이트에 접속할 수 없어, 이번에는 Mac 앱의 내장 브라우저로 원문 표를 읽고 수집기와 같은 해석 함수로 변환했다. 이웃한 두 학년도의 게시 기간이 겹치면(1~2월) 같은 날짜·제목의 일정은 캘린더에 한 번만 보인다.

### 출처 자료 갱신

Python 환경에 Beautiful Soup 4를 설치한 뒤 수집한다. 수집에 실패한 학교와 해석할 수 없는 표현은 터미널에 표시한다. 학교별 학년도, 시작일·종료일, 학사 주요 항목을 공식 원문과 대조한 후 등록한다. 갱신 작업은 등록된 항목과 같은 학교·학년도·날짜·제목을 중복 추가하지 않는다. 학교가 취소하거나 날짜를 변경한 항목의 기존 행은 별도로 확인한다. 단일 학교를 조회할 때는 수집기 출력 경로 뒤에 등록된 학교명을 추가한다.

```sh
python3 scripts/fetch-universities.py /tmp/arch-universities.json
ACADEMIC_YEAR=2027 python3 scripts/fetch-academic-calendars.py /tmp/arch-academic-events.json
node --env-file=.env.local scripts/seed-university-data.mjs /tmp/arch-universities.json /tmp/arch-academic-events.json
```
