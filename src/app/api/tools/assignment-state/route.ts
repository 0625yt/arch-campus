import { NextResponse } from "next/server";
import { z } from "zod";
import { tryGetOwnerId } from "@/lib/auth";
import { guardRateLimit } from "@/lib/ratelimit";
import { getAdminSupabase } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

const Scope = z.union([z.enum(["projects", "drafts"]), z.string().regex(/^chat:[0-9a-f-]{36}$/)]);
const ProjectIds = z.array(z.uuid()).min(1).max(100);
const State = z.object({
  id: z.uuid(),
  scope: Scope,
  title: z.string().max(180),
  version: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  snapshot: z.record(z.string(), z.json()),
  /** The account the editor was opened for; a save from a tab left open across a sign-in
   * change is refused instead of landing in the new account. */
  owner: z.string().min(1).max(64).optional(),
});
const headers = { "Cache-Control": "private, no-store" };
/** 403 with this header tells the client the signed-in account changed. */
const accountChanged = { ...headers, "X-Account-Changed": "1" };

function isCrossOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return Boolean(origin && origin !== new URL(request.url).origin);
}

export async function GET(request: Request) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return new Response(null, { status: 401, headers });
  const query = new URL(request.url).searchParams;
  const scope = Scope.safeParse(query.get("scope"));
  const id = z.uuid().nullable().safeParse(query.get("id"));
  if (!scope.success || !id.success) return new Response(null, { status: 400, headers });
  const owner = query.get("owner");
  if (owner && owner !== ownerId)
    return new Response(null, { status: 403, headers: accountChanged });
  const deleted = query.get("deleted");
  if (deleted !== null) {
    const ids = ProjectIds.safeParse(deleted.split(","));
    if (scope.data !== "projects" || id.data || !ids.success)
      return new Response(null, { status: 400, headers });
    const { data, error } = await getAdminSupabase()
      .from("assignment_project_deletions")
      .select("id")
      .eq("owner_id", ownerId)
      .in("id", ids.data);
    if (error) return new Response(null, { status: 503, headers });
    return NextResponse.json(
      data.map((row) => row.id),
      { headers },
    );
  }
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
  if (isCrossOrigin(request)) return new Response(null, { status: 403, headers });
  const body = await request.text();
  if (Buffer.byteLength(body) > 1_750_000) return new Response(null, { status: 413, headers });
  const parsed = State.safeParse(await new Response(body).json().catch(() => null));
  if (!parsed.success || parsed.data.version > Date.now() + 120_000)
    return new Response(null, { status: 400, headers });

  const { id, scope, title, version, snapshot, owner } = parsed.data;
  if (owner && owner !== ownerId)
    return new Response(null, { status: 403, headers: accountChanged });
  const { data, error } = await getAdminSupabase().rpc("save_assignment_workspace", {
    p_owner: ownerId,
    p_scope: scope,
    p_id: id,
    p_title: title,
    p_version: version,
    p_snapshot: snapshot as Json,
  });
  if (error) return new Response(null, { status: error.code === "PT410" ? 410 : 503, headers });
  return new Response(null, { status: data ? 204 : 409, headers });
}

export async function DELETE(request: Request) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return new Response(null, { status: 401, headers });
  if (isCrossOrigin(request)) return new Response(null, { status: 403, headers });
  const query = new URL(request.url).searchParams;
  const id = z.uuid().safeParse(query.get("id"));
  if (query.get("scope") !== "projects" || !id.success)
    return new Response(null, { status: 400, headers });
  const blocked = await guardRateLimit("default", `assignment-delete:${ownerId}`);
  if (blocked) return blocked;
  const { error } = await getAdminSupabase().rpc("delete_assignment_project", {
    p_owner: ownerId,
    p_id: id.data,
  });
  return new Response(null, { status: error ? 503 : 204, headers });
}
