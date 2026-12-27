"use client";
import {
  COGNITIVE_LEVELS,
  type CourseExamProfileT,
  type ExamItemT,
  type ExamMaterial,
  type ResolvedExamItem,
} from "@/lib/course-exam";

export function ItemAssessmentFields({
  item,
  materials,
  onChange,
}: {
  item: ResolvedExamItem;
  materials: ExamMaterial[];
  onChange: (patch: Partial<ExamItemT>) => void;
}) {
  return (
    <details className="my-4">
      <summary>출제 목표, 페이지 범위, 평가 기준</summary>
      <label>
        핵심 개념
        <input
          value={item.topic}
          maxLength={100}
          placeholder="예: 생략된 전제, 반복문 실행 추적"
          onChange={(e) => onChange({ topic: e.target.value })}
        />
      </label>
      <label>
        가상 적용 상황 (선택)
        <textarea
          rows={2}
          value={item.scenario}
          maxLength={240}
          placeholder="예: AI가 작성한 글을 검토 없이 제출하려는 학생이 있다."
          onChange={(e) => onChange({ scenario: e.target.value })}
        />
      </label>
      <p>
        원리를 가상 상황에 적용할 때만 사용합니다. 원문에 있는 실제 사례·규정이 필요한 문제를 가상
        상황으로 대체하지 않습니다.
      </p>
      <label>
        요구하는 사고 수준
        <select
          value={item.cognitiveLevel}
          onChange={(e) =>
            onChange({ cognitiveLevel: e.target.value as ResolvedExamItem["cognitiveLevel"] })
          }
        >
          {Object.entries(COGNITIVE_LEVELS).map(([key, text]) => (
            <option key={key} value={key}>
              {text}
            </option>
          ))}
        </select>
      </label>
      {materials
        .filter((m) => item.materialIds.includes(m.id))
        .map((m) => {
          const range = item.sourceRanges.find((r) => r.materialId === m.id);
          return (
            <div key={m.id} className="border-t border-[var(--color-line-strong)] py-3">
              <p>
                {m.title}, {m.pageCount ?? "쪽수 미확인"}
                {m.pageCount ? "쪽" : ""}
              </p>
              <label className="!flex-row">
                <input
                  type="checkbox"
                  checked={!!range}
                  onChange={(e) =>
                    onChange({
                      sourceRanges: e.target.checked
                        ? [
                            ...item.sourceRanges,
                            { materialId: m.id, fromPage: 1, toPage: m.pageCount ?? 1 },
                          ]
                        : item.sourceRanges.filter((r) => r.materialId !== m.id),
                    })
                  }
                />
                이 자료의 페이지 범위 지정
              </label>
              {range && (
                <div className="flex flex-wrap gap-4">
                  <label>
                    시작 페이지
                    <input
                      type="number"
                      min={1}
                      max={m.pageCount ?? 5000}
                      value={range.fromPage}
                      onChange={(e) =>
                        onChange({
                          sourceRanges: item.sourceRanges.map((r) =>
                            r.materialId === m.id ? { ...r, fromPage: Number(e.target.value) } : r,
                          ),
                        })
                      }
                    />
                  </label>
                  <label>
                    끝 페이지
                    <input
                      type="number"
                      min={1}
                      max={m.pageCount ?? 5000}
                      value={range.toPage}
                      onChange={(e) =>
                        onChange({
                          sourceRanges: item.sourceRanges.map((r) =>
                            r.materialId === m.id ? { ...r, toPage: Number(e.target.value) } : r,
                          ),
                        })
                      }
                    />
                  </label>
                </div>
              )}
            </div>
          );
        })}
      <p>
        문항별 평가 기준은 배점 합계가 {item.points}점이어야 합니다. 교수님이 제시한 기준과 직접
        작성한 연습 기준을 구분해주세요.
      </p>
      <label>
        평가 기준의 출처
        <select
          value={item.rubricOrigin}
          onChange={(e) => onChange({ rubricOrigin: e.target.value as "teacher" | "practice" })}
        >
          <option value="practice">직접 작성한 연습 기준</option>
          <option value="teacher">교수님이 제공한 기준</option>
        </select>
      </label>
      {item.rubric.map((r) => (
        <div key={r.id} className="flex flex-wrap gap-3 items-end">
          <label className="grow">
            평가 기준
            <input
              value={r.label}
              maxLength={200}
              onChange={(e) =>
                onChange({
                  rubric: item.rubric.map((c) =>
                    c.id === r.id ? { ...c, label: e.target.value } : c,
                  ),
                })
              }
            />
          </label>
          <label>
            기준 배점
            <input
              type="number"
              min={0.5}
              max={100}
              step={0.5}
              value={r.points}
              onChange={(e) =>
                onChange({
                  rubric: item.rubric.map((c) =>
                    c.id === r.id ? { ...c, points: Number(e.target.value) } : c,
                  ),
                })
              }
            />
          </label>
          <button
            type="button"
            onClick={() => onChange({ rubric: item.rubric.filter((c) => c.id !== r.id) })}
          >
            기준 삭제
          </button>
        </div>
      ))}
      <button
        type="button"
        disabled={item.rubric.length >= 6}
        onClick={() =>
          onChange({
            rubric: [
              ...item.rubric,
              {
                id: crypto.randomUUID(),
                label: "",
                points: Math.max(0.5, item.points - item.rubric.reduce((n, r) => n + r.points, 0)),
              },
            ],
          })
        }
      >
        평가 기준 추가
      </button>
      {item.rubric.length > 0 && (
        <p>
          기준 배점 합계 {item.rubric.reduce((n, r) => n + r.points, 0)} / {item.points}점
        </p>
      )}
    </details>
  );
}

export function MaterialMetadata({
  materials,
  tags,
  disabled,
  onChange,
}: {
  materials: ExamMaterial[];
  tags: CourseExamProfileT["materialTags"];
  disabled: boolean;
  onChange: (tags: CourseExamProfileT["materialTags"]) => void;
}) {
  return (
    <details>
      <summary className="min-h-11 py-2.5">파일명과 별도로 주차, 단원, 버전 지정</summary>
      <p>이번 시험의 자료 연결에 사용합니다. 버전 이름과 별도로 실제 본문 변경도 확인합니다.</p>
      {materials.map((m) => {
        const tag = tags.find((t) => t.materialId === m.id) ?? {
          materialId: m.id,
          week: null,
          unit: "",
          version: "",
        };
        const update = (patch: Partial<typeof tag>) =>
          onChange([...tags.filter((t) => t.materialId !== m.id), { ...tag, ...patch }]);
        return (
          <fieldset
            key={m.id}
            disabled={disabled}
            className="my-4 border-t border-[var(--color-line-strong)] pt-3"
          >
            <legend>{m.title}</legend>
            <div className="flex flex-wrap gap-4">
              <label>
                주차
                <input
                  type="number"
                  min={1}
                  max={52}
                  value={tag.week ?? ""}
                  onChange={(e) => update({ week: e.target.value ? Number(e.target.value) : null })}
                />
              </label>
              <label className="grow">
                단원·세부 번호
                <input
                  value={tag.unit}
                  maxLength={100}
                  placeholder="예: 1. 사실적 읽기 방법"
                  onChange={(e) => update({ unit: e.target.value })}
                />
              </label>
              <label>
                자료 버전
                <input
                  value={tag.version}
                  maxLength={80}
                  placeholder="예: 10월 수정본"
                  onChange={(e) => update({ version: e.target.value })}
                />
              </label>
            </div>
          </fieldset>
        );
      })}
      {tags.some((t) => !materials.some((m) => m.id === t.materialId)) && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange(tags.filter((t) => materials.some((m) => m.id === t.materialId)))}
        >
          삭제·이동된 자료의 주차 정보 해제
        </button>
      )}
    </details>
  );
}

export function AssessmentBlueprint({ profile }: { profile: CourseExamProfileT }) {
  return (
    <section aria-label="출제 구성 점검">
      <p>
        요구 능력별 문항 수와 배점입니다. 같은 개념을 여러 번 지정했다면 서로 다른 사례를 사용하는지
        확인해주세요.
      </p>
      <ul>
        {Object.entries(COGNITIVE_LEVELS).map(([key, text]) => {
          const items = profile.items.filter((i) => i.cognitiveLevel === key);
          return (
            <li key={key}>
              {text}: {items.length}문항, {items.reduce((n, i) => n + i.points, 0)}점
            </li>
          );
        })}
      </ul>
      {profile.items.length > 2 && profile.items.every((i) => i.cognitiveLevel === "recall") && (
        <p role="status">
          모든 문항이 암기·확인 중심입니다. 교수님 조건에 적용·분석이 있는지 확인해주세요.
        </p>
      )}
    </section>
  );
}
