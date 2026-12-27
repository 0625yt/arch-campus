import { NextResponse } from "next/server";
import { z } from "zod";
import { getOwnerId, UnauthorizedError } from "@/lib/auth";
import { previewTimetableReplace } from "@/lib/services/timetable";

export const runtime = "nodejs";

const RequestBody = z.object({
  termYear: z.number().int().min(2020).max(2099).nullable().optional(),
  termLabel: z.string().max(40).nullable().optional(),
  courseNames: z.array(z.string().min(1).max(80)).max(24),
});

/** Which registered courses a timetable replace would take off the calendar. Reads only. */
export async function POST(
  req: Request,
): Promise<NextResponse<{ ok: true; removed: string[] } | { ok: false; error: string }>> {
  let ownerId: string;
  try {
    ownerId = await getOwnerId();
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 401 });
    }
    throw e;
  }

  const parsed = RequestBody.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  }

  const result = await previewTimetableReplace({
    ownerId,
    termYear: parsed.data.termYear ?? null,
    termLabel: parsed.data.termLabel ?? null,
    courseNames: parsed.data.courseNames,
  });
  if (!result.ok) return NextResponse.json(result, { status: 500 });
  return NextResponse.json(result);
}
