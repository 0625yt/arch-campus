import { NextResponse } from "next/server";
import { z } from "zod";
import { tryGetOwnerId } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/admin";

const searchBody = z.object({ query: z.string().trim().min(1).max(100) });
const headers = { "Cache-Control": "private, no-store" };
const limit = 15;

export async function POST(request: Request) {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return NextResponse.json({ ok: false }, { status: 401, headers });
  const body = searchBody.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ ok: false }, { status: 400, headers });

  let query = getAdminSupabase()
    .from("materials")
    .select("id,title,course_id")
    .eq("owner_id", ownerId)
    .neq("type", "syllabus");
  for (const token of new Set(body.data.query.split(/\s+/u))) {
    // Korean filenames can use either composed or decomposed Unicode on import.
    const forms = [...new Set([token.normalize("NFC"), token.normalize("NFD")])];
    const escaped = forms.map((form) => form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    query = query.filter("title", "imatch", `(${escaped.join("|")})`);
  }
  const { data, error } = await query
    .order("uploaded_at", { ascending: false })
    .order("id")
    .limit(limit + 1);
  if (error) return NextResponse.json({ ok: false }, { status: 503, headers });
  return NextResponse.json({ items: data.slice(0, limit), more: data.length > limit }, { headers });
}
