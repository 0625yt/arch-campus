"use client";

import { Check, Search } from "lucide-react";
import { useEffect, useId, useState } from "react";
import form from "@/components/tool-form.module.css";
import type { UniversityOption } from "@/lib/university";

export function UniversityPicker({
  onSelect,
  allowManual = false,
  initial = null,
  initialText = "",
}: {
  onSelect?: (school: UniversityOption | null) => void;
  allowManual?: boolean;
  /** The school already saved, or its name when it was typed by hand. */
  initial?: UniversityOption | null;
  initialText?: string;
}) {
  const fieldId = useId();
  const [text, setText] = useState(initial?.name ?? initialText);
  const [selection, setSelection] = useState<UniversityOption | null>(initial);
  const [result, setResult] = useState<{
    query: string;
    schools: UniversityOption[];
    failed?: boolean;
  } | null>(null);
  const query = text.trim();
  useEffect(() => {
    if (selection || query.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/universities?q=${encodeURIComponent(query)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const payload: { schools: UniversityOption[] } = await response.json();
        if (!controller.signal.aborted) setResult({ query, schools: payload.schools });
      } catch {
        if (!controller.signal.aborted) setResult({ query, schools: [], failed: true });
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, selection]);

  const current = result?.query === query ? result : null;
  const searching = !selection && query.length >= 2;
  return (
    <div className="grid min-w-0 gap-2">
      <label htmlFor={fieldId} className="text-[16px] wght-620 text-fg">
        학교
        {allowManual && <span className="ml-1.5 text-[var(--color-urgent-strong)]">*</span>}
      </label>
      <div className="relative">
        <Search
          size={17}
          aria-hidden
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-fg-muted"
        />
        <input
          id={fieldId}
          type="search"
          name={allowManual ? "university" : undefined}
          required={allowManual}
          autoComplete="off"
          maxLength={100}
          value={text}
          placeholder="예: 건국대, 서울대학교"
          className={form.field}
          style={{ paddingLeft: 42 }}
          onChange={(event) => {
            setText(event.target.value);
            setSelection(null);
            onSelect?.(null);
          }}
        />
      </div>
      {allowManual && <input type="hidden" name="universityId" value={selection?.id ?? ""} />}
      {selection && (
        <p className="inline-flex items-center gap-1.5 text-[14px] text-[var(--color-accent)]">
          <Check size={15} aria-hidden />{" "}
          {[selection.region, selection.campus].filter(Boolean).join(", ")} 선택됨
        </p>
      )}
      {searching && !current?.schools.length && (
        <p role="status" className="break-keep text-[14px] leading-[1.5] text-fg-muted">
          {current?.failed
            ? "학교 검색을 잠시 사용할 수 없어요."
            : current
              ? "일치하는 학교가 없어요."
              : "학교를 검색하는 중이에요."}
          {allowManual && current && " 학교 이름을 직접 입력해 계속할 수 있어요."}
        </p>
      )}
      {searching && !!current?.schools.length && (
        <ul
          aria-label="학교 검색 결과"
          className="max-h-56 divide-y divide-line overflow-y-auto rounded-[20px] bg-group"
        >
          {current.schools.map((school) => (
            <li key={school.id}>
              <button
                type="button"
                className="flex min-h-12 w-full flex-wrap items-center justify-between gap-1 px-4 py-2 text-left hover:bg-surface"
                onClick={() => {
                  setSelection(school);
                  setText(school.name);
                  onSelect?.(school);
                }}
              >
                <span className="text-[16px] font-semibold text-fg">{school.name}</span>
                <span className="text-[14px] text-fg-muted">
                  {[school.region, school.campus].filter(Boolean).join(", ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
