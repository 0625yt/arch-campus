"use client";
import { cloneElement, isValidElement, type ReactElement, useActionState, useId } from "react";
import s from "@/components/auth-shell.module.css";
import form from "@/components/tool-form.module.css";
import { UniversityPicker } from "@/components/university-picker";
import type { UniversityOption } from "@/lib/university";
import type { OnboardingState } from "./actions";

/** What a student saved before, when they come back to change it. */
export interface SavedProfile {
  school: UniversityOption | null;
  university: string;
  department: string;
  year: number | null;
}

const TERM_LABEL: Record<"spring" | "fall", string> = {
  spring: "봄학기 (1학기)",
  fall: "가을학기 (2학기)",
};

export function OnboardingForm({
  action,
  next,
  defaultEmail,
  defaultDisplayName,
  defaultSemesterYear,
  defaultSemesterTerm,
  saved,
}: {
  action: (prev: OnboardingState, formData: FormData) => Promise<OnboardingState>;
  /** Page to open once the school is saved. */
  next?: string;
  defaultEmail: string;
  defaultDisplayName: string;
  defaultSemesterYear: number;
  defaultSemesterTerm: "spring" | "fall";
  saved?: SavedProfile;
}) {
  const [state, formAction, pending] = useActionState<OnboardingState, FormData>(action, undefined);

  return (
    <form action={formAction} className="mt-8 flex flex-col gap-6">
      {next && <input type="hidden" name="next" value={next} />}
      <Field label="표시 이름">
        <input
          type="text"
          name="displayName"
          defaultValue={(defaultDisplayName || defaultEmail.split("@")[0]).slice(0, 40)}
          placeholder="이름 또는 닉네임"
          className={inputClass}
          maxLength={40}
        />
      </Field>

      <UniversityPicker allowManual initial={saved?.school} initialText={saved?.university} />

      <Field label="전공" required>
        <input
          type="text"
          name="department"
          required
          defaultValue={saved?.department}
          placeholder="예: 컴퓨터공학과"
          className={inputClass}
          maxLength={60}
        />
      </Field>

      <Field label="학년" required>
        <div className="grid grid-cols-3 gap-2">
          {[1, 2, 3, 4, 5, 6].map((y) => (
            <YearChip key={y} year={y} chosen={saved?.year === y} />
          ))}
        </div>
      </Field>

      <Field label="이번 학기">
        <div className="flex gap-2">
          <input
            type="number"
            name="semesterYear"
            defaultValue={defaultSemesterYear}
            min={2020}
            max={2099}
            className={`${inputClass} flex-1`}
          />
          <select
            name="semesterTerm"
            defaultValue={defaultSemesterTerm}
            className={`${inputClass} flex-[1.4]`}
          >
            <option value="spring">{TERM_LABEL.spring}</option>
            <option value="fall">{TERM_LABEL.fall}</option>
          </select>
        </div>
      </Field>

      {state?.error && <p className="text-[15px] text-urgent-strong">{state.error}</p>}

      <div className="mt-2 flex flex-col gap-3">
        <button type="submit" disabled={pending} className={s.submit}>
          {pending ? "저장 중…" : saved ? "저장" : "시작하기"}
        </button>
        {!saved && (
          <p className="break-keep text-center text-[14px] leading-[1.5] text-sub">
            수강 과목은 시간표 또는 강의계획서를 올리면 한 번에 채워져요.
          </p>
        )}
      </div>
    </form>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  const controlId = useId();
  return (
    <label htmlFor={controlId} className="flex flex-col gap-2">
      <span className="flex items-center gap-1.5 text-[16px] wght-620 text-fg">
        {label}
        {required && <span className="text-[var(--color-urgent-strong)]">*</span>}
      </span>
      {isValidElement(children)
        ? cloneElement(children as ReactElement<{ id?: string }>, { id: controlId })
        : children}
    </label>
  );
}

function YearChip({ year, chosen }: { year: number; chosen: boolean }) {
  return (
    <label className="relative">
      <input
        type="radio"
        name="year"
        value={year}
        required
        defaultChecked={chosen}
        className="peer sr-only"
      />
      <span className="flex h-[52px] cursor-pointer items-center justify-center rounded-[16px] bg-group text-[16px] wght-560 text-fg peer-checked:bg-action peer-checked:text-on-action peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
        {year}학년
      </span>
    </label>
  );
}

const inputClass = form.field;
