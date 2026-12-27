import styles from "./landing.module.css";

const PROMISES = [
  {
    title: "내 자료는 나만 봐요",
    body: "올린 강의자료와 강의계획서는 공개나 공유 기능이 없어 다른 사용자에게 보이지 않아요.",
  },
  {
    title: "외부 AI는 필요한 만큼만",
    body: "요약, 문제, 일정 추출에 필요한 내용만 외부 AI 처리 시스템으로 전달될 수 있어요.",
  },
  {
    title: "일정은 내가 확정해요",
    body: "찾아낸 날짜와 제목을 고치거나 빼고, 고른 일정만 캘린더에 저장해요.",
  },
  {
    title: "근거 없는 문제는 걸러요",
    body: "자료와 맞지 않는 문제, 중복 보기, 잘못된 정답 표시를 먼저 검사해요.",
  },
  {
    title: "AI 초안은 초안으로",
    body: "글 초안에는 표시가 붙고, 내 표현으로 다시 쓰는 단계를 거쳐요.",
  },
  {
    title: "언제든 지울 수 있어요",
    body: "자료는 하나씩, 계정은 설정에서 학습 데이터와 함께 삭제를 요청할 수 있어요.",
  },
] as const;

/** 가입 직전의 불안을 줄이는 약속 목록. */
export function PromiseSection() {
  return (
    <section id="promise" className={styles.promise} aria-labelledby="promise-title">
      <h2 id="promise-title" className={styles.headline}>
        편리함보다
        <br />
        먼저 지키는 것
      </h2>
      <ul className={styles.promises}>
        {PROMISES.map((item) => (
          <li key={item.title}>
            <h3>{item.title}</h3>
            <p>{item.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
