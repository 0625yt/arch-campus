"use client";

import { useState } from "react";
import { TimetableReplaceDialog } from "@/app/dashboard/calendar/import/timetable-replace-dialog";

/** The timetable replace dialog with fixed course names, for screenshots. */
export function TimetableDialogPreview({ removed }: { removed: string[] }) {
  const [open, setOpen] = useState(true);
  return (
    <TimetableReplaceDialog
      removed={open ? removed : null}
      onClose={() => setOpen(false)}
      onConfirm={() => setOpen(false)}
    />
  );
}
