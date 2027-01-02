"use client";

import { ChevronRight } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Modal } from "@/components/modal";
import plain from "@/components/plain.module.css";
import form from "@/components/tool-form.module.css";
import { LECTURE_TITLE_MAX } from "@/lib/lecture-recording";

/** One row of the quiet list at the end of a lecture. */
export function MoreRow({
  children,
  value,
  danger = false,
  ...button
}: {
  children: ReactNode;
  value?: string;
  danger?: boolean;
} & Pick<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "disabled">) {
  return (
    <li>
      <button type="button" className={`${plain.row} disabled:opacity-50`} {...button}>
        <span className={`${plain.name} ${danger ? "text-urgent-strong" : ""}`}>{children}</span>
        {value ? (
          <span role="status" className={plain.value}>
            {value}
          </span>
        ) : danger ? null : (
          <ChevronRight size={18} aria-hidden />
        )}
      </button>
    </li>
  );
}

export function RenameLecture({
  open,
  title,
  onClose,
  onSave,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onSave: (title: string) => void;
}) {
  const id = useId();
  const [value, setValue] = useState(title);
  return (
    <Modal open={open} onClose={onClose} title="제목 바꾸기" size="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) onSave(value.trim());
        }}
      >
        <label htmlFor={id} className="sr-only">
          수업 제목
        </label>
        <input
          id={id}
          value={value}
          maxLength={LECTURE_TITLE_MAX}
          onChange={(e) => setValue(e.target.value)}
          className={form.field}
        />
        <button type="submit" disabled={!value.trim()} className={`${form.go} mt-4 w-full`}>
          저장
        </button>
      </form>
    </Modal>
  );
}
