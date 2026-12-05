import { ArrowUpRight, FileText, Library } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  ANSWER_FORMATS,
  type CourseExamProfileT,
  type ExamMaterial,
  examKind,
  suggestExamScopeMaterials,
} from "@/lib/course-exam";
import { KIND_LABELS } from "@/lib/quiz-composition";
import styles from "./exam.module.css";

export function ExamScope({
  courseId,
  profile,
  materials,
  disabled,
  onSelect,
  onEditItems,
  actions,
}: {
  courseId: string;
  profile: CourseExamProfileT;
  materials: ExamMaterial[];
  disabled: boolean;
  onSelect: (ids: string[]) => void;
  onEditItems: () => void;
  actions?: ReactNode;
}) {
  const selectedIds = profile.scopeMaterialIds ?? [];
  const available = new Map(materials.map((material) => [material.id, material]));
  const readable = materials.filter((material) => material.readable);
  const suggestions = suggestExamScopeMaterials(profile.noticeHighlights?.scope ?? "", readable);
  const suggestedIds = new Set(suggestions.map((material) => material.id));
  const scopeSources = selectedIds.map((id) => available.get(id));
  const formatByMaterial = new Map<string, Set<string>>();
  for (const { scope, format } of profile.noticeHighlights?.scopeFormats ?? []) {
    for (const material of suggestExamScopeMaterials(scope, readable)) {
      const detail = scope.replace(/^\s*\d{1,2}\s*주차(?:의)?\s*[·:-]?\s*/u, "").trim();
      // A topic within a week only labels a file whose title or tag also names that topic.
      if (
        detail !== scope &&
        detail &&
        ![material.title, material.unit ?? ""].some((value) =>
          value
            .normalize("NFKC")
            .replace(/\s+/gu, "")
            .includes(detail.normalize("NFKC").replace(/\s+/gu, "")),
        )
      )
        continue;
      const formats = formatByMaterial.get(material.id) ?? new Set<string>();
      formats.add(format);
      formatByMaterial.set(material.id, formats);
    }
  }

  return (
    <section className={`${styles.card} ${styles.scopeCard}`} aria-labelledby="exam-scope-title">
      <header className={styles.scopeHeader}>
        <div>
          <h2 id="exam-scope-title">
            <Library size={19} aria-hidden /> 시험 범위와 연결 자료
          </h2>
        </div>
        {profile.items.length > 0 && (
          <button
            type="button"
            className={styles.quietButton}
            disabled={disabled}
            onClick={onEditItems}
          >
            문항별 연결 편집
          </button>
        )}
      </header>

      {profile.items.length > 0 ? (
        <ul className={styles.scopeRows} aria-label="문항별 출제 범위">
          {[...profile.items]
            .sort((a, b) => a.number - b.number)
            .map((item) => (
              <li key={item.number} className={styles.scopeRow}>
                <div>
                  <p className={styles.scopeMeta}>
                    {item.number}번 · {KIND_LABELS[examKind(item.answerFormat)]}
                    {examKind(item.answerFormat) === "essay" &&
                      ` (${ANSWER_FORMATS[item.answerFormat]})`}
                    {` · ${item.points}점`}
                  </p>
                  <h3>{item.label}</h3>
                  <p>{item.sourceRequirement}</p>
                </div>
                <ul className={styles.sourceLinks} aria-label={`${item.number}번 연결 자료`}>
                  {item.materialIds.length ? (
                    item.materialIds.map((id) => (
                      <SourceLink
                        key={id}
                        courseId={courseId}
                        material={available.get(id)}
                        pageRange={item.sourceRanges.find((range) => range.materialId === id)}
                      />
                    ))
                  ) : (
                    <li className={styles.scopeMissing}>연결 자료가 필요해요</li>
                  )}
                </ul>
              </li>
            ))}
        </ul>
      ) : (
        <>
          {scopeSources.length ? (
            <ul className={styles.sourceLinks} aria-label="선택한 시험 범위 자료">
              {scopeSources.map((material, index) => (
                <SourceLink
                  key={selectedIds[index]}
                  courseId={courseId}
                  material={material}
                  formats={formatByMaterial.get(selectedIds[index])}
                />
              ))}
            </ul>
          ) : (
            <div>
              <p className={styles.scopeMissing}>
                {suggestions.length
                  ? `공지와 제목·주차가 맞는 자료 ${suggestions.length}개를 찾았어요. 출제에 쓸 자료를 선택해 주세요.`
                  : "연습 문제를 만들 때 사용할 자료를 연결해 주세요."}
              </p>
              {suggestions.length > 0 && (
                <ul className={styles.sourceLinks} aria-label="추천 시험 범위 자료">
                  {suggestions.slice(0, 4).map((material) => (
                    <SourceLink
                      key={material.id}
                      courseId={courseId}
                      material={material}
                      formats={formatByMaterial.get(material.id)}
                    />
                  ))}
                  {suggestions.length > 4 && (
                    <li className={styles.scopeMissing}>외 {suggestions.length - 4}개</li>
                  )}
                </ul>
              )}
            </div>
          )}
          {!materials.length ? (
            <Link className={styles.scopeUpload} href={`/dashboard/study/${courseId}#upload-zone`}>
              수업 자료 추가 <ArrowUpRight size={15} aria-hidden />
            </Link>
          ) : (
            <details className={styles.scopePicker}>
              <summary>
                {selectedIds.length ? "연결 자료 변경" : "연결 자료 선택"}{" "}
                <span>{selectedIds.length}/6</span>
              </summary>
              <fieldset disabled={disabled}>
                <legend className="sr-only">문제 생성에 사용할 자료</legend>
                {suggestions.length > 0 && !selectedIds.length && suggestions.length <= 6 && (
                  <button
                    type="button"
                    className={styles.quietButton}
                    onClick={() => onSelect(suggestions.map((material) => material.id))}
                  >
                    추천 자료 {suggestions.length}개 선택
                  </button>
                )}
                {selectedIds
                  .filter((id) => !available.has(id))
                  .map((id) => (
                    <label key={id}>
                      <input
                        type="checkbox"
                        checked
                        onChange={() => onSelect(selectedIds.filter((value) => value !== id))}
                      />{" "}
                      사용할 수 없는 자료 · 연결 해제
                    </label>
                  ))}
                {[...materials]
                  .sort((a, b) => Number(suggestedIds.has(b.id)) - Number(suggestedIds.has(a.id)))
                  .map((material) => {
                    const checked = selectedIds.includes(material.id);
                    return (
                      <label key={material.id}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!checked && (!material.readable || selectedIds.length >= 6)}
                          onChange={(event) =>
                            onSelect(
                              event.target.checked
                                ? [...selectedIds, material.id]
                                : selectedIds.filter((id) => id !== material.id),
                            )
                          }
                        />
                        <span>
                          {material.title}
                          {!material.readable ? (
                            <small>본문 확인 필요</small>
                          ) : suggestedIds.has(material.id) ? (
                            <small>추천</small>
                          ) : null}
                        </span>
                      </label>
                    );
                  })}
              </fieldset>
            </details>
          )}
        </>
      )}
      {actions && <div className={styles.cardFooter}>{actions}</div>}
    </section>
  );
}

function SourceLink({
  courseId,
  material,
  pageRange,
  formats,
}: {
  courseId: string;
  material: ExamMaterial | undefined;
  pageRange?: { fromPage: number; toPage: number };
  formats?: Set<string>;
}) {
  if (!material)
    return <li className={styles.scopeMissing}>사용할 수 없는 자료 · 연결 변경 필요</li>;
  const pages = pageRange
    ? pageRange.fromPage === pageRange.toPage
      ? `${pageRange.fromPage}쪽`
      : `${pageRange.fromPage}–${pageRange.toPage}쪽`
    : null;
  return (
    <li>
      <Link href={`/dashboard/study/${courseId}/${material.id}`}>
        <FileText size={15} aria-hidden />
        <span>{material.title}</span>
        <ArrowUpRight size={13} aria-hidden />
      </Link>
      {(pages || !material.readable || formats?.size) && (
        <p>
          {[...(formats ?? []), pages, !material.readable && "본문 확인 필요"]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </li>
  );
}
