"use client";

import { useEffect } from "react";
import { offlineEnabledFor } from "@/lib/offline/device";
import { type OfflineQuestion, putOfflineItem } from "@/lib/offline/store";
import { summaryBlocks } from "@/lib/offline/summary-blocks";

/**
 * Keeps the summary on screen for offline reading, only where the student turned offline
 * saving on for this account (settings). Renders nothing.
 */
export function OfflineSummarySaver({
  ownerId,
  materialId,
  title,
  course,
  version,
}: {
  ownerId: string;
  materialId: string;
  title: string;
  course: string | null;
  /** Changes when the summary is remade, so the new one replaces the old copy. */
  version: string;
}) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: version is the signal to save again.
  useEffect(() => {
    if (!offlineEnabledFor(ownerId)) return;
    let tries = 0;
    let timer = 0;
    const save = () => {
      const target = document.querySelector(".arch-print-target");
      if (!target) {
        // The summary may still be hydrating; give it a few seconds.
        if (++tries < 10) timer = window.setTimeout(save, 500);
        return;
      }
      const blocks = summaryBlocks(target);
      if (blocks.length === 0) return;
      const now = Date.now();
      void putOfflineItem({
        kind: "summary",
        ownerId,
        id: materialId,
        title,
        course,
        blocks,
        savedAt: now,
        openedAt: now,
      }).catch(() => {});
    };
    timer = window.setTimeout(save, 300);
    return () => window.clearTimeout(timer);
  }, [ownerId, materialId, title, course, version]);
  return null;
}

/** The same for a question set, with its answers fetched for the device copy. */
export function OfflineQuizSaver({ ownerId, quizId }: { ownerId: string; quizId: string }) {
  useEffect(() => {
    if (!offlineEnabledFor(ownerId)) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/offline/quizzes/${quizId}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) return;
        const body = (await response.json()) as {
          ok: boolean;
          quiz?: {
            title: string;
            courseName: string | null;
            questions: OfflineQuestion[];
          };
        };
        // Switched off, or signed out, while it loaded.
        if (!body.ok || !body.quiz || !offlineEnabledFor(ownerId)) return;
        const now = Date.now();
        await putOfflineItem({
          kind: "quiz",
          ownerId,
          id: quizId,
          title: body.quiz.title,
          course: body.quiz.courseName,
          questions: body.quiz.questions,
          savedAt: now,
          openedAt: now,
        });
      } catch {
        // Offline copies are a convenience; the page works without one.
      }
    })();
    return () => controller.abort();
  }, [ownerId, quizId]);
  return null;
}
