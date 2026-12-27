"use client";

import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "./confirm-dialog";

type Question = {
  title: string;
  description?: string;
  confirmLabel?: string;
  destructive?: boolean;
  /** Only something to read: one button, no choice. */
  notice?: boolean;
};
type Pending = Question & { answer: (yes: boolean) => void };

let show: ((pending: Pending) => void) | null = null;

/** Our own sheet instead of the browser's confirm box. Resolves false when it is dismissed. */
export function ask(question: Question): Promise<boolean> {
  return new Promise((resolve) => {
    if (show) show({ ...question, answer: resolve });
    else resolve(false);
  });
}

/** Our own sheet instead of the browser's alert box. */
export function tell(title: string, description?: string): Promise<boolean> {
  return ask({ title, description, notice: true });
}

/** Mounted once in the dashboard layout; `ask` and `tell` open it from anywhere below. */
export function AskHost() {
  const [pending, setPending] = useState<Pending | null>(null);
  const current = useRef<Pending | null>(null);

  useEffect(() => {
    show = (next) => {
      current.current?.answer(false);
      current.current = next;
      setPending(next);
    };
    return () => {
      show = null;
      current.current?.answer(false);
      current.current = null;
    };
  }, []);

  function close(yes: boolean) {
    current.current?.answer(yes);
    current.current = null;
    setPending(null);
  }

  return (
    <ConfirmDialog
      open={pending !== null}
      title={pending?.title ?? ""}
      description={pending?.description}
      confirmLabel={pending?.confirmLabel ?? "확인"}
      cancelLabel={pending?.notice ? null : "취소"}
      destructive={pending?.destructive}
      onConfirm={() => close(true)}
      onClose={() => close(false)}
    />
  );
}
