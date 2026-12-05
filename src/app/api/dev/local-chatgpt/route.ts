import { tryGetOwnerId } from "@/lib/auth";
import {
  connectLocalChatGpt,
  disconnectLocalChatGpt,
  finishLogin,
  getLocalChatGpt,
  localChatGptEnabled,
} from "@/lib/local-chatgpt";

export const runtime = "nodejs";

async function authorize(request: Request) {
  const host = request.headers.get("host") ?? "";
  if (!localChatGptEnabled() || !/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/u.test(host)) {
    return new Response(null, { status: 404 });
  }
  const origin = request.headers.get("origin");
  if (request.method !== "GET" && origin !== `http://${host}` && origin !== `https://${host}`) {
    return new Response(null, { status: 403 });
  }
  return (await tryGetOwnerId()) ?? new Response(null, { status: 401 });
}

function json(data: object, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const owner = await authorize(request);
  if (owner instanceof Response) return owner;
  try {
    return json(await getLocalChatGpt(owner));
  } catch {
    return json(
      { error: "이 PC의 Codex에 접근하지 못했어요. Codex CLI가 설치되어 있는지 확인해 주세요." },
      503,
    );
  }
}

export async function POST(request: Request) {
  const owner = await authorize(request);
  if (owner instanceof Response) return owner;
  const body = await request.json().catch(() => null);
  try {
    switch (body?.action) {
      case "connect":
        return json({ url: await connectLocalChatGpt(owner) });
      case "cancel":
        finishLogin(owner);
        return json({ ok: true });
      case "disconnect":
        await disconnectLocalChatGpt(owner);
        return json({ ok: true });
      default:
        return new Response(null, { status: 400 });
    }
  } catch {
    return json(
      { error: "Codex 연결을 완료하지 못했어요. 로그인 창을 닫은 뒤 다시 시도해 주세요." },
      503,
    );
  }
}
