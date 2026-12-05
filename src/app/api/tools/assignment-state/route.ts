import { NextResponse } from "next/server";
import { z } from "zod";
import { tryGetOwnerId } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

const Scope = z.union([z.enum(["projects", "drafts"]), z.string().regex(/^chat:[0-9a-f-]{36}$/)]);
const State = z.object({
  id: z.uuid(),
  scope: Scope,
  title: z.string().max(180),
  version: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  snapshot: z.record(z.string(), z.json()),
});
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return new Response(null, { status: 401, headers });
  const query = new URL(request.url).searchParams;
  const scope = Scope.safeParse(query.get("scope"));
  const id = z.uuid().nullable().safeParse(query.get("id"));
  if (!scope.success || !id.success) return new Response(null, { status: 400, headers });
  const table = getAdminSupabase().from("assignment_workspaces");
  if (id.data) {
    const { data, error } = await table
      .select("id, title, version, snapshot")
      .eq("owner_id", ownerId)
      .eq("scope", scope.data)
      .eq("id", id.data)
      .maybeSingle();
    if (error) return new Response(null, { status: 503, headers });
    return NextResponse.json(data, { headers });
  }
  const { data, error } = await table
    .select("id, title, version")
    .eq("owner_id", ownerId)
    .eq("scope", scope.data)
    .order("version", { ascending: false })
    .limit(500);
  if (error) return new Response(null, { status: 503, headers });
  return NextResponse.json(data, { headers });
}

export async function PUT(request: Request) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return new Response(null, { status: 401, headers });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin)
    return new Response(null, { status: 403, headers });
  const body = await request.text();
  if (Buffer.byteLength(body) > 1_750_000) return new Response(null, { status: 413, headers });
  const parsed = State.safeParse(await new Response(body).json().catch(() => null));
  if (!parsed.success || parsed.data.version > Date.now() + 120_000)
    return new Response(null, { status: 400, headers });

  const { id, scope, title, version, snapshot } = parsed.data;
  const { data, error } = await getAdminSupabase().rpc("save_assignment_workspace", {
    p_owner: ownerId,
    p_scope: scope,
    p_id: id,
    p_title: title,
    p_version: version,
    p_snapshot: snapshot as Json,
  });
  if (error) return new Response(null, { status: 503, headers });
  return new Response(null, { status: data ? 204 : 409, headers });
}
