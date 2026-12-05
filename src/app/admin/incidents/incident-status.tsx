"use client";

import { useRouter } from "next/navigation";
import { type ChangeEvent, useOptimistic, useState, useTransition } from "react";
import { incidentStatuses, incidentStatusLabels } from "@/lib/operation-incident";

type Status = (typeof incidentStatuses)[number];

export function IncidentStatus({
  id,
  status,
  canEdit,
}: {
  id: string;
  status: Status;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [displayedStatus, setDisplayedStatus] = useOptimistic(status);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(false);

  function update(event: ChangeEvent<HTMLSelectElement>) {
    const next = event.currentTarget.value as Status;
    setError(false);
    startTransition(async () => {
      setDisplayedStatus(next);
      try {
        const response = await fetch(`/api/admin/incidents/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: next }),
        });
        if (!response.ok) throw new Error();
        startTransition(() => router.refresh());
      } catch {
        setError(true);
      }
    });
  }

  return (
    <label className="grid content-start gap-1 whitespace-nowrap text-xs text-neutral-600">
      처리 상태
      <select
        value={displayedStatus}
        disabled={pending || !canEdit}
        onChange={update}
        className="min-h-11 rounded-lg border border-line bg-white px-2 text-sm font-semibold text-fg"
      >
        {incidentStatuses.map((item) => (
          <option key={item} value={item}>
            {incidentStatusLabels[item]}
          </option>
        ))}
      </select>
      {error && (
        <span role="alert" className="text-red-700">
          저장에 실패했어요.
        </span>
      )}
    </label>
  );
}
