import "server-only";
import { recordAudit } from "@/lib/audit";
import { getAdminSupabase } from "@/lib/supabase/admin";

const BATCH = 100;

/** Off unless switched on: this deletes students' files for good. */
export function unusedFileCleanupEnabled(raw = process.env.UNUSED_FILE_CLEANUP): boolean {
  return raw?.trim() === "on";
}

/**
 * Deletes uploaded files that no screen can open but that still fill a student's storage quota.
 * The rule for "unused" lives in 0069 `unused_material_files`. One small batch per run, removed
 * right after the list is read, so a file registered in the meantime is unlikely to be hit.
 */
export async function removeUnusedMaterialFiles(): Promise<number> {
  if (!unusedFileCleanupEnabled()) return 0;
  const admin = getAdminSupabase();
  const { data, error } = await admin.rpc("unused_material_files", { p_limit: BATCH });
  if (error) {
    console.error("[unused-files] lookup failed", { code: error.code });
    return 0;
  }
  if (!data.length) return 0;

  const removal = await admin.storage.from("materials").remove(data.map((file) => file.name));
  if (removal.error) {
    console.error("[unused-files] removal failed", { error: removal.error.message });
    return 0;
  }

  // Storage answers with the files it really removed; only those go in the audit log.
  const removed = new Set(removal.data.map((file) => file.name));
  const byOwner = new Map<string, { files: string[]; bytes: number }>();
  for (const file of data) {
    if (!removed.has(file.name)) continue;
    const [ownerId, filename] = file.name.split("/");
    const entry = byOwner.get(ownerId) ?? { files: [], bytes: 0 };
    entry.files.push(filename);
    entry.bytes += file.size_bytes;
    byOwner.set(ownerId, entry);
  }
  for (const [ownerId, { files, bytes }] of byOwner) {
    // The owner goes in target_id: a file can outlive its account, and owner_id is a foreign key.
    await recordAudit({
      ownerId: null,
      action: "material.cleanup",
      targetType: "user",
      targetId: ownerId,
      metadata: { files, bytes },
    });
  }
  return removed.size;
}
