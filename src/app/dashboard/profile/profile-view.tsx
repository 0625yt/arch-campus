import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { CourseArch } from "@/components/course-arch";
import { PalFigure } from "@/components/pal-figure";
import { type ArchStage, archButton } from "@/lib/course-arch";
import {
  isReward,
  PAL_HATS,
  PAL_ITEMS,
  PAL_REWARDS,
  type Pal,
  type PalFace,
  type PalReward,
} from "@/lib/pal";
import styles from "./profile.module.css";

export interface ProfileArch {
  id: string;
  name: string;
  color: string | null;
  stage: ArchStage;
}

/** Hats and things, free ones first, in the order the shelf shows them. */
const SHELF = [
  ["hat", "sprout"],
  ["hat", "ribbon"],
  ["hat", "phones"],
  ["hat", "cap"],
  ["item", "books"],
  ["item", "coffee"],
] as const;

function archLine(arches: ProfileArch[]): string | null {
  if (!arches.length) return null;
  const done = arches.filter((a) => a.stage === 4).length;
  const close = arches.find((a) => a.stage === 3);
  const first = `이번 학기 아치 ${arches.length}개 중 ${done}개를 다 쌓았어요.`;
  return close ? `${first}\n${close.name} 아치는 돌 하나 남았어요.` : first;
}

export function ProfileView({
  name,
  meta,
  pal,
  face,
  moodLine,
  arches,
  earned,
  editHref = "/dashboard/profile/edit",
}: {
  name: string;
  meta: string | null;
  pal: Pal;
  face: PalFace;
  moodLine: string | null;
  arches: ProfileArch[];
  earned: PalReward[];
  editHref?: string;
}) {
  const have = new Set(earned);
  const line = archLine(arches);
  return (
    <div className={styles.profile}>
      <div className={styles.heroSide}>
        <PalFigure pal={pal} face={face} label={`${name}의 점토 친구`} className={styles.hero} />
        <h1 className={styles.name}>{name}</h1>
        {meta && <p className={styles.meta}>{meta}</p>}
        {moodLine && <p className={styles.mood}>{moodLine}</p>}
        <Link href={editHref} className={styles.stone} style={archButton("blue") as CSSProperties}>
          꾸미기
        </Link>
      </div>

      <div className={styles.infoSide}>
        <section>
          <h2 className={styles.h2}>이번 학기 아치</h2>
          <p className={styles.lead}>
            {line ?? "과목을 넣으면 공부 단계를 마칠 때마다 돌이 하나씩 놓여요."}
          </p>
          {arches.length > 0 && (
            <ul className={styles.arches}>
              {arches.map((arch) => (
                <li key={arch.id}>
                  <CourseArch
                    name={arch.name}
                    color={arch.color}
                    stage={arch.stage}
                    small
                    className={styles.archPic}
                  />
                  <span className={styles.archName}>{arch.name}</span>
                  <span className={styles.archSub}>
                    {arch.stage === 4 ? "다 쌓음" : `돌 ${4 - arch.stage}개 남음`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className={styles.h2}>모은 장식</h2>
          <p className={styles.lead}>공부하면서 하나씩 생겨요.</p>
          <ul className={styles.shelf}>
            {SHELF.map(([kind, value]) => {
              const locked = isReward(value) && !have.has(value);
              const shown: Pal = {
                ...pal,
                hat: kind === "hat" ? value : "none",
                item: kind === "item" ? value : "none",
              };
              return (
                <li key={value} className={styles.thing} data-locked={locked || undefined}>
                  <span className={styles.thumb} data-item={kind === "item" || undefined}>
                    <PalFigure pal={shown} face={face} small />
                  </span>
                  <span>{kind === "hat" ? PAL_HATS[value] : PAL_ITEMS[value]}</span>
                  {locked && <small>{PAL_REWARDS[value].short}</small>}
                </li>
              );
            })}
          </ul>
        </section>

        <nav className={styles.links} aria-label="계정">
          <Link href="/onboarding?next=/dashboard/profile">
            이름과 학교 고치기 <ChevronRight size={16} aria-hidden />
          </Link>
          <Link href="/dashboard/settings">
            설정 <ChevronRight size={16} aria-hidden />
          </Link>
        </nav>
      </div>
    </div>
  );
}
