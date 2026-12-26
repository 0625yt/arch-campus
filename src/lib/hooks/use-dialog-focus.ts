"use client";

import { type RefObject, useEffect } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** A modal opened from inside this panel owns the keyboard until it closes. */
export function isCoveredByModal(root: HTMLElement): boolean {
  return [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].some(
    (modal) => modal !== root && !modal.contains(root),
  );
}

/** Content that swaps inside an open dialog drops the focus to the page; bring it back. */
export function useFocusStaysInside(ref: RefObject<HTMLElement | null>, open: boolean) {
  useEffect(() => {
    const root = ref.current;
    if (!open || !root) return;
    const observer = new MutationObserver(() => {
      const active = document.activeElement;
      if (!active || active === document.body) root.focus({ preventScroll: true });
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [ref, open]);
}

/** Focus for a hand-made sheet: moves in when it opens, stays while tabbing, returns on close. */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, open: boolean) {
  useFocusStaysInside(ref, open);
  useEffect(() => {
    const root = ref.current;
    if (!open || !root) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!root.contains(before)) root.focus({ preventScroll: true });
    function onKey(event: KeyboardEvent) {
      // Hidden at this width, or another dialog is on top.
      if (event.key !== "Tab" || !root?.getClientRects().length || isCoveredByModal(root)) return;
      const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (item) => item.offsetParent !== null && item.tabIndex >= 0,
      );
      const edge = event.shiftKey ? items[0] : items.at(-1);
      const next = event.shiftKey ? items.at(-1) : items[0];
      const active = document.activeElement;
      if (active === edge || active === root || !root.contains(active)) {
        if (active === root && !event.shiftKey) return;
        event.preventDefault();
        next?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      // Focus that has already moved on, such as into another dialog, stays where it is.
      const active = document.activeElement;
      const lost = !active || active === document.body || root.contains(active);
      if (lost && before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [ref, open]);
}
