"use client";

import { MessageCircle } from "lucide-react";
import { useState } from "react";
import type { FeedbackTargetType } from "@/lib/schemas/feedback";
import { FeedbackModal } from "./feedback-modal";

interface Props {
  targetType: FeedbackTargetType;
  targetId: string;
  generationId?: string;
  quizQuestionIndex?: number;
  label?: string;
  className?: string;
}

export function FeedbackTriggerButton({
  targetType,
  targetId,
  generationId,
  quizQuestionIndex,
  label = "피드백",
  className = "",
}: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`spring-press inline-flex min-h-11 items-center gap-1.5 text-[14px] tracking-[-0.02em] wght-500 text-sub hover:text-fg ${className}`}
      >
        <MessageCircle aria-hidden size={17} strokeWidth={1.9} />
        {label}
      </button>
      {open && (
        <FeedbackModal
          targetType={targetType}
          targetId={targetId}
          generationId={generationId}
          quizQuestionIndex={quizQuestionIndex}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
