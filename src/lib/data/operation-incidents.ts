import { after } from "next/server";
import { DEV_FALLBACK_USER_ID } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/admin";

export function recordUploadFailure({
  ownerId,
  filenames,
  files = [],
  stage,
  message,
}: {
  ownerId: string;
  filenames: string[];
  files?: Array<{ storagePath: string; filename: string }>;
  stage: "upload-url" | "register-material";
  message: string;
}) {
  if (ownerId === DEV_FALLBACK_USER_ID) return;
  after(async () => {
    try {
      const { error } = await getAdminSupabase()
        .from("operation_incidents")
        .insert({
          owner_id: ownerId,
          source: "upload_failure",
          filename: filenames[0] ?? null,
          related_materials: filenames.slice(1),
          source_files: files,
          tool: "material-upload",
          stage,
          error_message: message,
        })
        .abortSignal(AbortSignal.timeout(3_000));
      if (error)
        console.error("[operation-incidents] upload log failed", { stage, code: error.code });
    } catch {
      console.error("[operation-incidents] upload log unavailable", { stage });
    }
  });
}
