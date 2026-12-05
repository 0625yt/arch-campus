import { createContext } from "react";

export const AssignmentStartContext = createContext(0);

export function assignmentStorageKey(ownerId: string, section: string) {
  return `arch-campus:assignment:v1:${ownerId}:${section}`;
}

/** Read again on every write so independent tabs can save different assignments. */
export function readSavedAssignments<T>(key: string): Record<string, T> {
  const data: unknown = JSON.parse(window.localStorage.getItem(key) ?? "{}");
  return data && typeof data === "object" && !Array.isArray(data)
    ? (data as Record<string, T>)
    : {};
}

export function saveAssignment<T>(key: string, id: string, assignment: T) {
  window.localStorage.setItem(
    key,
    JSON.stringify({ ...readSavedAssignments<T>(key), [id]: assignment }),
  );
}

export type AccountAssignment = { id: string; title: string; version: number };
export type AssignmentSyncStatus = "waiting" | "saving" | "saved" | "offline" | "conflict";

export async function loadAssignmentState<T>(scope: string, id?: string): Promise<T> {
  const query = new URLSearchParams({ scope });
  if (id) query.set("id", id);
  const response = await fetch(`/api/tools/assignment-state?${query}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(3500),
  });
  if (!response.ok) throw new Error("Could not load account assignment");
  return response.json();
}

export type AssignmentSnapshot<T> = AccountAssignment & { snapshot: T };

export async function syncAssignmentState(
  scope: string,
  entry: AssignmentSnapshot<object>,
): Promise<AssignmentSyncStatus> {
  const body = JSON.stringify({ scope, ...entry });
  try {
    const response = await fetch("/api/tools/assignment-state", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: new Blob([body]).size < 60_000,
      signal: AbortSignal.timeout(8000),
    });
    return response.ok ? "saved" : response.status === 409 ? "conflict" : "offline";
  } catch {
    return "offline";
  }
}

export const assignmentSyncLabels = {
  waiting: "",
  saving: "계정에 저장 중",
  saved: "계정에 저장됨",
  offline: "이 기기에 저장됨 · 계정 연결을 확인해 주세요",
  conflict: "계정에 더 최근 버전이 있어요 · 이 기기에도 사본이 남아 있어요",
};
