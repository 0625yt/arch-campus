import { tryGetOwnerId } from "@/lib/auth";
import { CALENDAR_HEADERS, exportCalendar } from "@/lib/data/calendar-export";

export const runtime = "nodejs";

export async function GET() {
  const ownerId = await tryGetOwnerId();
  if (!ownerId) return Response.json({ ok: false, error: "로그인이 필요해요." }, { status: 401 });
  try {
    return new Response(await exportCalendar(ownerId), {
      headers: {
        ...CALENDAR_HEADERS,
        "content-disposition": `attachment; filename="arch-calendar-${new Date().toISOString().slice(0, 10)}.ics"`,
      },
    });
  } catch {
    return Response.json({ ok: false, error: "일정을 내보내지 못했어요." }, { status: 500 });
  }
}
