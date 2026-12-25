import { ArrowRight, ArrowUpRight, BookOpen, CalendarDays, Check, FileText } from "lucide-react";
import Link from "next/link";
import styles from "./campus.module.css";

/** The wide home before any class is registered. */
export function EmptyTimetable({ importHref }: { importHref: string }) {
  return (
    <section className={styles.welcome} aria-labelledby="campus-start-title">
      <div className={styles.welcomeMain}>
        <div>
          <h2 id="campus-start-title" className={styles.welcomeTitle}>
            내 시간표를
            <br className="hidden sm:block" /> <span>한곳에 모으기</span>
          </h2>
          <p className={styles.welcomeDescription}>
            시간표 이미지를 올리거나 직접 입력해 수업 시간과 강의실을 확인하세요.
          </p>
          <Link href={importHref} className={styles.primaryAction}>
            시간표 등록 시작 <ArrowRight size={17} aria-hidden />
          </Link>
        </div>
        <div className={styles.scheduleArt} aria-hidden="true">
          <div className={styles.paperBack} />
          <div className={styles.paper}>
            <div className={styles.paperHeader}>
              <span>이번 주</span>
              <CalendarDays size={17} />
            </div>
            <div className={styles.paperDays}>
              {["월", "화", "수", "목", "금"].map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>
            <div className={styles.paperGrid}>
              <span className={styles.paperClass} style={{ gridColumn: "1", gridRow: "1 / 3" }}>
                <BookOpen size={16} />
              </span>
              <span className={styles.paperClass} style={{ gridColumn: "3", gridRow: "2 / 4" }}>
                <FileText size={16} />
              </span>
              <span className={styles.paperClass} style={{ gridColumn: "5", gridRow: "1 / 3" }}>
                <BookOpen size={16} />
              </span>
              <span className={styles.paperClass} style={{ gridColumn: "2", gridRow: "4 / 6" }} />
              <span className={styles.paperClass} style={{ gridColumn: "4", gridRow: "4 / 6" }} />
            </div>
          </div>
          <span className={styles.paperNote}>
            <Check size={15} /> 내 시간표를 한눈에
          </span>
        </div>
      </div>
      <div className={styles.startSteps}>
        <StartStep
          icon={<FileText size={18} />}
          title="자료에서 공부 시작"
          description="과목 없이 올려도 바로 요약"
          href="/dashboard/study/unassigned#upload-zone"
        />
        <StartStep
          icon={<BookOpen size={18} />}
          title="틀린 문제 다시 보기"
          description="쌓인 오답을 과목별로 복습"
          href="/dashboard/review"
        />
      </div>
    </section>
  );
}

function StartStep({
  icon,
  title,
  description,
  href,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  href: string;
}) {
  return (
    <Link href={href} className={styles.startStep}>
      <div className={styles.stepContent}>
        <span className={styles.stepTitle}>
          {icon}
          {title}
        </span>
        <span className={styles.stepDescription}>{description}</span>
      </div>
      <ArrowUpRight className={styles.stepArrow} size={17} aria-hidden />
    </Link>
  );
}
