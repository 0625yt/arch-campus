import styles from "./home.module.css";

/** 아침에 홈을 열었을 때 보이는 "오늘 할 일" 요약을 그대로 옮긴 장면. 예시 데이터. */
export function DaySection() {
  return (
    <section id="day" className={styles.day} aria-labelledby="day-title">
      <div className={styles.dayCopy}>
        <h2 id="day-title" className={styles.headline}>
          아침에 열면,
          <br />
          오늘 할 일부터.
        </h2>
        <p className={styles.lede}>
          캘린더를 뒤지고 PDF를 다시 찾지 않아도 돼요. 마감과 시험, 복습할 문제 중 지금 손대야 할
          것을 먼저 보여 드려요.
        </p>
      </div>

      <div className={styles.dayBoard}>
        <div className={styles.dayFocus}>
          <p className={styles.dayLabel}>지금 먼저 할 일</p>
          <p className={styles.dayTitle}>자료구조 과제 3 제출</p>
          <p className={styles.dayMeta}>오늘 23:59 마감, 제출 조건은 강의계획서 p.2</p>
          <p className={styles.dayCountdown}>
            9시간 <span>남았어요</span>
          </p>
        </div>
        <ul className={styles.dayList} aria-label="오늘 이어서 할 일 예시">
          <li>
            <strong>운영체제 5주차 복습</strong>
            <small>틀린 문제 4개</small>
            <em>12분</em>
          </li>
          <li>
            <strong>인지심리학 발표 준비</strong>
            <small>대본 초안 다듬기</small>
            <em>D-2</em>
          </li>
          <li>
            <strong>자료구조 중간고사</strong>
            <small>범위 3~7주차, 시험 준비실에서 계획</small>
            <em>D-4</em>
          </li>
        </ul>
      </div>
    </section>
  );
}
