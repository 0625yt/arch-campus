# 대학 과제 도구 품질 점검

대학 공개 자료의 기준을 바탕으로 국내 수업에 맞는 가상 과제와 근거 자료를 구성했다. 과제 안내문과 관측 데이터는 테스트용으로 작성했다. 실제 학생 산출물이나 교수가 채점한 성적을 사용하지 않았다.

| 유형 | 참고 기준 | 적용 내용 |
| --- | --- | --- |
| 논증·비평 | [Harvard College Writing Center의 과제 읽기](https://writingcenter.fas.harvard.edu/tips-reading-assignment-prompt), [논지](https://writingcenter.fas.harvard.edu/thesis), [반론](https://writingcenter.fas.harvard.edu/counterargument) | 과제에서 요구하는 비교·분석 행동을 읽고, 주장·근거·반론·결론의 연결을 검토한다. |
| 실험 | [University of Michigan 실험 보고서 평가표](https://crlt.umich.edu/gsis/p7_11), [Monash University 공학 실험 보고서 예시](https://www.monash.edu/student-academic-success/excel-at-writing/annotated-assessment-samples/engineering/engineering-lab-report) | 목적과 절차의 재현성, 단위가 있는 결과, 반복 측정과 불확실성의 한계를 각각 확인한다. |
| 발표 | [Carnegie Mellon University 발표 평가표 안내](https://www.cmu.edu/corecompetencies/communication/resources-and-tools/oral-presentation-rubric/index.html), [UC Santa Cruz의 발표 평가표](https://iraps.ucsc.edu/assessment/examples/pbsci_oral-presentation.pdf) | 청중에게 맞는 설명 순서, 읽기 쉬운 시각 자료, 해석의 한계와 질의응답을 확인한다. |

## 실제 생성 전후

| 과제 | 기존 결과 | 보완 후 결과와 남은 검토 |
| --- | --- | --- |
| 도서관 예약 정책 논증 | 야간 예약 80건 중 19건 미사용을 인용했다. 공통 비교 기준을 예고했지만 두 대안 각각에 적용한 설명이 약했다. | 학생이 원하는 접근성·관리 부담 기준을 두 대안에 적용했다. 오전 현장 등록과 저녁 예약 관찰을 직접 비교하기 어렵다고 명시했다. 관리 부담의 실제 크기는 추가 측정이 필요하다. |
| 단열재 실험 보고 | 섹션 3개 중 본문 2개. 47°C와 51°C가 본문에만 있었으며 표와 고찰 초안이 빠졌다. | 목적·방법·측정 결과·고찰 4개 섹션에 본문이 생겼다. 두 온도가 편집 가능한 표에 들어갔다. 재료당 1회 측정, 열 손실 미통제, 교정 기록 부재를 명시했다. |
| 분리배출 시범사업 제안 | 운영 제안을 냈으나 현황 수치가 후속 판단과 이어지지 않았다. | 문제·관찰·실행·판단을 4개 섹션으로 분리했다. 42건 중 12건의 기준값과 동일 시간대 전후 비교 조건을 반영했다. 확대 기준의 수치와 예산은 확인이 필요하다. |
| 단열재 연구 발표 | 4장 흐름과 대본을 화면에서 볼 수 있었다. | 5장 PPTX에 단위가 있는 표, 출처 표기, 발표자 노트가 포함됐다. 근거 인용이 확인된 3장에는 대본 초안이 있었고, 나머지 장은 작성 및 리허설 메모를 열 수 있었다. |

초안 후 교정은 검증된 인용과 사용자 메모가 있을 때 한 번 실행한다. 인용이 확인되지 않는 수정은 반영하지 않는다. 실험 표는 같은 분류 안에서 원문에 실제로 연결된 값과 단위를 확인한다. 교정은 잠정 해석의 적절성까지 검토하지만 출처 일치 검사는 의미적 정확성이나 평가 기준 충족을 보증하지 않는다.

같은 사례를 다시 생성하면 문장과 초안 수는 달라질 수 있다. 목표 쪽수는 완성할 문서의 분량이며 테스트의 짧은 관측 자료만으로 지정 분량 전부를 채우지는 않았다. 산출물은 [docx](https://docx.js.org/)와 [PptxGenJS](https://gitbrent.github.io/PptxGenJS/docs/usage-saving/)로 생성하고, 번호와 단위 및 OOXML 내부의 편집 가능한 표와 발표자 노트를 검사했다.
