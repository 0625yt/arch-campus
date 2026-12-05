# 운영 오류 대응과 배포

## 관리자 화면에서 복구

1. 운영 오류에서 실패 단계와 메시지를 확인한다. 재현에 필요한 경우 오류 카드에서 비공개 원본을 확인한다.
2. 일시적인 공급자 오류로 끝난 첫 요약·문제 작업에 **해결하기**가 표시된다. 저장된 본문으로 기존 작업을 한 번 실행한다. 버튼을 누른 관리자와 시각은 오류 기록에 남는다.
3. 같은 화면에서 대기, 실행, 결과 저장 완료 또는 실패를 확인한다. 화면은 15초마다 갱신된다. 실행 중에는 기존 작업의 체크포인트를 사용한다. 결과가 저장된 경우에 오류를 해결로 표시한다.
4. 재실행으로 해결하기 어려운 경우 **GitHub 이슈 초안 열기**에서 가상 자료로 재현 절차를 작성한다. 저장소가 공개되어 있으므로 공개 이슈에는 학생 원본, 원본 주소, 파일명, 계정 정보와 원시 오류 로그를 붙이지 않는다.

대기 중인 복구는 기존 운영 워커가 다시 집어갈 수 있다. 중복 요청은 원자적으로 막고 요약·문제 실행에는 기존 월간 AI 예산 제한이 적용된다. 새 구독은 필요하지 않으며 재처리 호출은 기존 모델 사용량에 포함된다.

## 코드 수정이 필요한 경우

1. 공개 이슈에 가상 파일과 기대 동작을 정리한다. 필요하면 GitHub Copilot cloud agent에 이슈를 배정해 수정 PR을 만든다.
2. 수정 PR에 장애를 재현하는 테스트를 포함한다. 기존 GitHub **Quality**에서 타입, 단위 테스트, 문서 링크, 빌드, 브라우저 테스트 결과를 확인한다.
3. 검토한 소스로 Vercel 후보를 만들고 실제 장애 동선의 스모크 테스트를 한다. 운영 도메인 전환 전에 업로드, 오류 기록, 기존 학습 결과 저장 동선을 테스트 계정으로 확인한다.
4. 운영자가 운영 도메인 전환을 승인한다. 전환 후 업로드 성공률, 처리 오류율과 기존 워커 상태를 확인한다. 회귀가 발견되면 Vercel Instant Rollback으로 마지막 정상 배포로 돌린다. DB 변경을 포함한 수정은 두 배포 버전이 함께 동작할 수 있는지도 확인한다.

## 운영 사례와 비용

- **Datadog**은 감지된 이벤트나 상태 변경에 사전 정의한 작업을 연결하고, 필요한 단계에서 승인을 받아 다음 자동화를 실행한다. [Incident Management Automations](https://docs.datadoghq.com/incident_response/incident_management/setup_and_configuration/automations/) · [Work Item Approvals](https://docs.datadoghq.com/incident_response/work_management/approvals/)
- **Sentry Seer**는 로그와 코드에서 원인을 찾고 수정 PR을 만든다. Team은 월 결제 기준 $29이고 Seer는 별도 과금이다. 공식 요금표에서 Seer 신규 크레딧제 견적은 조회할 수 없었다. [Seer Issue Fix](https://docs.sentry.io/api/seer/start-seer-issue-fix/) · [Sentry 요금](https://sentry.io/pricing/)
- **GitHub Copilot**은 이슈를 배정받아 코드와 테스트를 작성하고 검토용 PR을 올린다. 공식 개인 Pro는 월 $10부터이며 클라우드 에이전트가 크레딧을 사용한다. 표준 GitHub 호스팅 Actions 러너는 공개 저장소에서 무료다. 유료 Linux 2코어 러너는 분당 $0.006으로 10분에 $0.06이다. [Copilot 가격](https://github.com/features/copilot/plans) · [Actions 과금](https://docs.github.com/en/billing/concepts/product-billing/github-actions) · [러너 단가](https://docs.github.com/en/billing/reference/actions-runner-pricing)
- **Netflix·Google Kayenta**는 변경 후보를 소량의 실제 트래픽에 노출해 기존 배포와 지표를 비교한다. 기준을 충족하면 승격하고, 실패하거나 애매하면 중단하거나 운영자 판단으로 넘긴다. Vercel Rolling Releases는 Pro와 Enterprise에서 제공된다. [Kayenta 운영 사례](https://cloud.google.com/blog/products/gcp/introducing-kayenta-an-open-automated-canary-analysis-tool-from-google-and-netflix) · [Vercel Rolling Releases](https://vercel.com/docs/rolling-releases)
