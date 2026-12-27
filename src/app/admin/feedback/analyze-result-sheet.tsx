"use client";
import { Modal } from "@/components/modal";
import { keyedItems } from "@/lib/keyed-items";
import styles from "../admin.module.css";

const SEVERITY: Record<string, { label: string; tone?: string }> = {
  high: { label: "급함", tone: "bad" },
  mid: { label: "보통", tone: "wait" },
  low: { label: "낮음" },
};

export interface Cluster {
  title: string;
  /** "high" | "mid" | "low" is asked for, but the model may answer something else. */
  severity: string;
  feedbackIds: string[];
  suspectedPromptSection: string;
  suggestedFix: string;
}

export function AnalyzeResultSheet({
  clusters,
  onClose,
}: {
  clusters: Cluster[];
  onClose: () => void;
}) {
  return (
    <Modal open onClose={onClose} title="AI로 묶은 결과" size="lg">
      <p className={styles.sub}>
        참고용 제안이에요. 자동으로 바뀌지 않으니 프롬프트는 직접 고쳐 주세요.
      </p>
      {clusters.length === 0 ? (
        <p className={`${styles.empty} mt-4`}>묶인 문제가 없어요.</p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {keyedItems(clusters).map(({ item: c, key }) => (
            <li key={key} className={`${styles.card} grid gap-2`}>
              <p className="flex flex-wrap items-center gap-2">
                <span className={styles.badge} data-tone={SEVERITY[c.severity]?.tone}>
                  {SEVERITY[c.severity]?.label ?? "미분류"}
                </span>
                <span className={styles.title}>{c.title}</span>
              </p>
              <p className="text-[15px] leading-[22px]">{c.suggestedFix}</p>
              <p className={styles.facts}>
                <span>피드백 {c.feedbackIds.length}개</span>
                <span>살펴볼 곳: {c.suspectedPromptSection}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
