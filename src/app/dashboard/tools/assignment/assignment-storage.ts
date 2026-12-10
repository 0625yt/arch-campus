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

export function removeSavedAssignments(key: string, ids: string[]) {
  const assignments = readSavedAssignments(key);
  for (const id of ids) delete assignments[id];
  window.localStorage.setItem(key, JSON.stringify(assignments));
}

export type AccountAssignment = { id: string; title: string; version: number };
export type AssignmentSyncStatus =
  | "waiting"
  | "saving"
  | "saved"
  | "offline"
  | "conflict"
  | "deleted"
  | "account";

async function readAccountAssignments<T>(query: URLSearchParams): Promise<T> {
  const response = await fetch(`/api/tools/assignment-state?${query}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(3500),
  });
  if (!response.ok) throw new Error("Could not load account assignment");
  return response.json();
}

export function loadAssignmentState<T>(scope: string, id?: string, owner?: string): Promise<T> {
  const query = new URLSearchParams({ scope });
  if (id) query.set("id", id);
  if (owner) query.set("owner", owner);
  return readAccountAssignments<T>(query);
}

export async function loadDeletedAssignmentIds(ids: string[]): Promise<string[]> {
  const requests = [];
  for (let start = 0; start < ids.length; start += 100) {
    requests.push(
      readAccountAssignments<string[]>(
        new URLSearchParams({
          scope: "projects",
          deleted: ids.slice(start, start + 100).join(","),
        }),
      ),
    );
  }
  return (await Promise.all(requests)).flat();
}

export async function deleteAssignmentProject(id: string) {
  const query = new URLSearchParams({ scope: "projects", id });
  const response = await fetch(`/api/tools/assignment-state?${query}`, {
    method: "DELETE",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("Could not delete account assignment");
}

export type AssignmentSnapshot<T> = AccountAssignment & { snapshot: T };

export async function syncAssignmentState(
  scope: string,
  entry: AssignmentSnapshot<object>,
  owner?: string,
): Promise<AssignmentSyncStatus> {
  const body = JSON.stringify({ scope, ...entry, ...(owner ? { owner } : {}) });
  try {
    const response = await fetch("/api/tools/assignment-state", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: new Blob([body]).size < 60_000,
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) return "saved";
    if (response.status === 409) return "conflict";
    if (response.status === 410) return "deleted";
    if (response.headers.get("X-Account-Changed")) return "account";
    return "offline";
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
  deleted: "저장한 과제를 삭제했어요.",
  account: "다른 계정으로 바뀌어 저장을 멈췄어요 · 이 기기에 사본이 있어요",
};
