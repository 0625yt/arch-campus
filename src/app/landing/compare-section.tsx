import Link from "next/link";
import type { CSSProperties } from "react";
import { type ArchTone, type PileSize, pileStone } from "@/lib/course-arch";
import styles from "./landing.module.css";
import {
  ARCH_HOURS,
  CHORES,
  ESTIMATE_BASIS,
  MANUAL_HOURS,
  PLUS_ARCH_LABEL,
  PRICE_LABEL,
  SAVED_HOURS,
} from "./offer";

/** A stone is as thick as the hours it stands for. */
const sizeOf = (hours: number): PileSize => (hours > 10 ? "thick" : hours > 5 ? "mid" : "thin");

/**
 * What a student does by hand with only an AI chat, against the same term in arch: two piles of
 * the same work, then the list. The hours are an estimate, so the basis stands right below.
 */
export function CompareSection() {
  return (
    <section id="why" className={styles.compare} aria-labelledby="why-title">
      <div className={styles.sectionHead}>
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

      <div className={styles.piles}>
        <figure>
          <Pile stones={CHORES.map((c) => ({ tone: c.tone, size: sizeOf(c.manualHours) }))} />
          <figcaption>
            AI 채팅만 쓸 때 <b>{MANUAL_HOURS}시간</b>
          </figcaption>
        </figure>
        <figure>
          <Pile stones={[{ tone: "blue", size: sizeOf(ARCH_HOURS) }]} />
          <figcaption>
            arch에서는 <b>{ARCH_HOURS}시간</b>
          </figcaption>
        </figure>
      </div>
      <p className={styles.saved}>한 학기에 약 {SAVED_HOURS}시간을 아낄 수 있어요</p>
      <p className={styles.basis}>{ESTIMATE_BASIS}</p>

      <ul className={styles.chores}>
        {CHORES.map((chore) => (
          <li key={chore.task}>
            {/* biome-ignore lint/performance/noImgElement: a small render that is already sized */}
            <img src={pileStone(chore.tone, sizeOf(chore.manualHours))} alt="" loading="lazy" />
            <strong>{chore.task}</strong>
            <span>
              <small>AI 채팅만 쓸 때</small>
              {chore.manual}
            </span>
            <span data-arch>
              <small>arch에서는</small>
              {chore.arch}
            </span>
          </li>
        ))}
      </ul>

      <div className={styles.price} id="price">
        <p>
          정식 출시 후 예정 가격 <b>{PRICE_LABEL}부터</b>
        </p>
        <p>
          AI 구독이 있는 학생의 플러스 가격이에요. 구독이 없으면 arch의 AI가 들어간{" "}
          {PLUS_ARCH_LABEL}이에요. 지금은 베타라 무료예요.{" "}
          <Link href="/plans">요금제 전체 보기</Link>
        </p>
      </div>
    </section>
  );
}

/** The same stones as the review pile, first one at the bottom. */
function Pile({ stones }: { stones: Array<{ tone: ArchTone; size: PileSize }> }) {
  return (
    <span className={styles.pile} aria-hidden>
      {stones.map(({ tone, size }, i) => (
        <span key={tone} data-size={size} style={{ "--nth": i } as CSSProperties}>
          {/* biome-ignore lint/performance/noImgElement: a layer of the pile, sized by CSS */}
          <img src={pileStone(tone, size)} alt="" loading="lazy" />
        </span>
      ))}
    </span>
  );
}
