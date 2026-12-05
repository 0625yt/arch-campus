import { z } from "zod";
import { tryGetOwnerId } from "@/lib/auth";
import { createSignedReadUrl } from "@/lib/storage";
import { getAdminSupabase } from "@/lib/supabase/admin";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return new Response(null, { status: 401, headers });
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return new Response(null, { status: 404, headers });

  const query = new URL(request.url).searchParams;
  const page = z.coerce.number().int().min(1).max(10_000).safeParse(query.get("page"));
  const { data, error } = await getAdminSupabase()
    .from("materials")
    .select("storage_path")
    .eq("owner_id", ownerId)
    .eq("id", id.data)
    .maybeSingle();
  if (error) return new Response("자료를 불러오지 못했어요.", { status: 503, headers });

  const path = data?.storage_path ?? `${ownerId}/assignment-${id.data}.pdf`;
  try {
    const url = new URL(await createSignedReadUrl({ storagePath: path, ownerId, ttlSec: 300 }));
    if (page.success && path.toLowerCase().endsWith(".pdf")) url.hash = `page=${page.data}`;
    return new Response(null, { status: 302, headers: { ...headers, Location: url.href } });
  } catch {
    return new Response("원본 파일을 열 수 없어요.", { status: 404, headers });
  }
}
