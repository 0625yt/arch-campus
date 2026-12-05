import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Json } from "@/lib/supabase/types";
import { isOwnedMaterialPath } from "@/lib/upload-policy";

const sourceFile = z.object({
  storagePath: z.string().min(1).max(500),
  filename: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .transform((name) => name.replace(/[\p{Cc}/\\]/gu, "_")),
  materialId: z.uuid().optional(),
});

export function incidentSourceFiles(ownerId: string, files: Json) {
  if (!Array.isArray(files)) return [];
  const sources = new Map<string, z.infer<typeof sourceFile> & { key: string }>();
  for (const entry of files) {
    const parsed = sourceFile.safeParse(entry);
    if (!parsed.success || !isOwnedMaterialPath(ownerId, parsed.data.storagePath)) continue;
    const file = parsed.data;
    const key = createHash("sha256").update(file.storagePath).digest("hex");
    if (!sources.has(key)) sources.set(key, { ...file, key });
  }
  return [...sources.values()];
}
