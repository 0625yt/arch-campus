import Link from "next/link";
import styles from "./home.module.css";
import {
  ARCH_HOURS,
  CHORES,
  ESTIMATE_BASIS,
  MANUAL_HOURS,
  PLUS_ARCH_LABEL,
  PRICE_LABEL,
  SAVED_HOURS,
} from "./offer";

/**
 * 차별점 장면. AI 채팅만 쓸 때 학생이 손으로 하던 일과 arch에서 바뀌는 점을 나란히 둔다.
 * 시간은 예상치라 계산 기준을 바로 아래에 적는다.
 */
export function CompareSection() {
  return (
    <section id="why" className={styles.compare} aria-labelledby="why-title">
      <div className={styles.compareHead}>
        <h2 id="why-title" className={styles.headline}>
          채팅창은 다음 주의
          <br />
          나를 기억하지 못해요
        </h2>
        <p className={styles.lede}>
          AI에게 물어보는 건 쉬워졌지만, 자료를 모으고 일정을 옮기고 복습을 챙기는 일은 여전히 내
          몫이었죠. arch는 그 반복을 학기 내내 대신 이어 가요.
        </p>
      </div>

      <div className={styles.compareTable}>
        <div className={styles.compareRow} data-head aria-hidden>
          <span />
          <span>AI 채팅만 쓸 때</span>
          <span>arch에서는</span>
        </div>
        <ul className={styles.compareList}>
          {CHORES.map((chore) => (
            <li key={chore.task} className={styles.compareRow}>
              <strong>{chore.task}</strong>
              <span className={styles.compareManual}>
                <small>AI 채팅만 쓸 때</small>
                {chore.manual}
              </span>
              <span className={styles.compareArch}>
                <small>arch에서는</small>
                {chore.arch}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className={styles.offer} id="price">
        <div className={styles.offerHours}>
          <p className={styles.offerLabel}>한 학기에 아끼는 시간</p>
          <p className={styles.offerBig}>약 {SAVED_HOURS}시간</p>
          <p className={styles.offerMeta}>
            손으로 {MANUAL_HOURS}시간 걸리던 일이 {ARCH_HOURS}시간으로
          </p>
        </div>
        <div className={styles.offerPrice}>
          <p className={styles.offerLabel}>정식 출시 후 예정 가격</p>
          <p className={styles.offerBig}>{PRICE_LABEL}부터</p>
          <p className={styles.offerMeta}>
            AI 구독이 있는 학생의 플러스 가격이에요. 구독이 없으면 arch의 AI가 들어간{" "}
            {PLUS_ARCH_LABEL}이에요. 지금은 베타라 무료예요.{" "}
            <Link href="/plans">요금제 전체 보기</Link>
          </p>
        </div>
      </div>
      <p className={styles.offerNote}>{ESTIMATE_BASIS}</p>
    </section>
  );
}
