import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { CourseArch } from "@/components/course-arch";
import { PalPicture } from "@/components/pal/pal-picture";
import { type ArchStage, archButton } from "@/lib/course-arch";
import { PAL_FORM_KEYS, PAL_FORMS, type Pal, type PalDay, palForm } from "@/lib/pal";
import { PalHero } from "./pal-hero";
import styles from "./profile.module.css";

export interface ProfileArch {
  id: string;
  name: string;
  color: string | null;
  stage: ArchStage;
}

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
  day,
  arches,
  editHref = "/dashboard/profile/edit",
}: {
  name: string;
  meta: string | null;
  pal: Pal;
  day: PalDay | null;
  /** Null when they could not be read. */
  arches: ProfileArch[] | null;
  editHref?: string;
}) {
  const now = palForm(pal, day);
  const line = arches && archLine(arches);
  return (
    <div className={styles.profile}>
      <div className={styles.heroSide}>
        <PalHero name={name} pal={pal} day={day} />
        <h1 className={styles.name}>{name}</h1>
        {meta && <p className={styles.meta}>{meta}</p>}
        {pal.auto && day && <p className={styles.mood}>{day.line}</p>}
        <Link href={editHref} className={styles.stone} style={archButton("blue") as CSSProperties}>
          꾸미기
        </Link>
      </div>

      <div className={styles.infoSide}>
        <section>
          <h2 className={styles.h2}>이번 학기 아치</h2>
          <p className={styles.lead}>
            {arches
              ? (line ?? "과목을 넣으면 공부 단계를 마칠 때마다 돌이 하나씩 놓여요.")
              : "지금은 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요."}
          </p>
          {arches && arches.length > 0 && (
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

        {pal.auto && (
          <section>
            <h2 className={styles.h2}>이럴 때 변해요</h2>
            <p className={styles.lead}>시간표와 마감, 복습 기록을 보고 스스로 변신해요.</p>
            <ul className={styles.forms}>
              {PAL_FORM_KEYS.filter((form) => form !== "arch").map((form) => (
                <li
                  key={form}
                  className={styles.form}
                  aria-current={(day && form === now) || undefined}
                >
                  <PalPicture
                    form={form}
                    tone={pal.tone}
                    face={pal.face}
                    small
                    className={styles.formPic}
                  />
                  {PAL_FORMS[form].when}
                </li>
              ))}
            </ul>
          </section>
        )}

        <nav className={styles.links} aria-label="계정">
          <Link href="/onboarding?edit=1&next=/dashboard/profile">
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
