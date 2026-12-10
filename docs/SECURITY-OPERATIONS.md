# 운영 보안 검증

## 관리자와 자료 보호

- 운영 오류에서 연결된 원본 파일명을 오류별로 확인한다. 전송이 완료되지 않았거나 파일 연결 정보가 없는 기록은 원본이 없다고 표시한다.
- 원본 다운로드와 관리자 쓰기 작업은 관리자로 등록된 계정의 2단계 인증을 요구한다. 관리자는 [보안 설정](https://archcampus.kr/dashboard/settings/security)에서 인증 앱을 등록한다. 다운로드는 감사 기록 저장이 확인된 뒤 60초짜리 링크를 반환한다.
- 관리자 응답에 브라우저와 CDN의 저장 금지를 적용했다. 필수 보안 헤더는 강제하고 전체 CSP는 Report-Only로 관찰한다.
- 감사 로그 집계는 서버만 읽을 수 있다. 작업 상태, 사용량과 감사 로그 기록은 서버만 쓰고, 사용자의 자기 데이터 조회와 작업 Realtime은 유지한다.

## 코드와 배포 검증

- GitHub Actions는 [actionlint](https://github.com/rhysd/actionlint)와 [zizmor](https://docs.zizmor.sh/)로 워크플로를 검사한다. PR에 [Dependency Review](https://github.com/actions/dependency-review-action)를 적용하고, 운영 의존성 감사는 실패 시 차단한다. 개발 의존성 감사 결과도 CI에 출력한다. 액션은 커밋 SHA로 고정한다.
- 코드 검증을 통과한 소스에서 `vercel deploy --prod --skip-domain --yes`로 후보를 만든다. `node scripts/verify-vercel-release.mjs <deployment-id>`로 운영 프로젝트와 준비 상태, 보안 헤더 및 비인증 관리자 접근 차단을 점검한다.
- 기능 스모크 테스트를 통과한 경우 같은 명령에 `--promote`를 추가한다. 승격 직전에 현재 운영 배포가 바뀌었는지 다시 확인하고, 승격 후 운영 도메인에서 스모크 검사를 반복한다. 기존 배포 ID를 기록해 필요 시 [Instant Rollback](https://vercel.com/docs/instant-rollback)에서 사용한다.
- 네트워크의 자료와 운영 DB에 접근하지 않고도 저장소 이력은 `gitleaks git --redact --no-banner .`로 검사할 수 있다. GitHub의 Secret Scanning과 Push Protection도 활성화되어 있다.
- `Security` 워크플로가 PR·main·매주 월요일에 CodeQL(`security-extended`), Semgrep 커뮤니티 규칙, Gitleaks(전체 이력), Bearer 개인정보 리포트를 돌린다. CodeQL·Semgrep·Bearer 결과는 Security 탭에 올라가고 PR을 막지 않는다. Gitleaks는 찾으면 실패한다. Bearer 리포트(`bearer-privacy-report` 산출물)는 코드가 다루는 개인정보 종류와 외부 전송처 목록이라 처리방침의 위탁·국외 이전 표를 갱신할 때 기준으로 쓴다.
- `DAST` 워크플로는 러너 안에서 띄운 로컬 운영 빌드에만 OWASP ZAP baseline(수동 검사)을 돌린다. 매주 월요일과 수동 실행. 운영 주소에는 돌리지 않는다.
- 최근 점검 결과는 [2026-12-10 개인정보·보안 점검](audit/2026-12-10-privacy-security-audit.md).

## HWP 변환 서비스

변환 엔드포인트는 요청 본문을 읽기 전에 서버 토큰을 확인한다. LibreOffice는 비루트 컨테이너에서 변환별로 분리된 프로필을 사용한다. 의존성은 잠금 파일로 설치한다. 별도 Render 배포 절차는 [변환 서비스 문서](../services/hwp-converter/README.md)를 따른다.
