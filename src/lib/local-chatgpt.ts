import "server-only";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { z } from "zod";

const AccountResult = z.object({
  account: z
    .object({ type: z.string(), email: z.string().optional(), planType: z.string().optional() })
    .nullable(),
});
const ModelList = z.object({
  data: z.array(
    z.object({
      model: z.string(),
      displayName: z.string(),
      hidden: z.boolean().optional(),
      isDefault: z.boolean().optional(),
    }),
  ),
  nextCursor: z.string().nullable().optional(),
});
const LoginResult = z.object({ type: z.literal("chatgpt"), authUrl: z.url() });
const RpcMessage = z.object({
  id: z.number().optional(),
  method: z.string().optional(),
  result: z.unknown().optional(),
  error: z.unknown().optional(),
});

export function localChatGptEnabled() {
  return process.env.NODE_ENV === "development" && process.env.ARCH_LOCAL_CHATGPT === "1";
}

async function startCodex(ownerId: string, onClose?: () => void) {
  const ownerKey = createHash("sha256").update(ownerId).digest("hex");
  const codexHome = join(homedir(), ".arch-campus", "codex", ownerKey);
  await mkdir(codexHome, { recursive: true, mode: 0o700 });

  const child = spawn(
    "codex",
    ["app-server", "--listen", "stdio://", "-c", 'cli_auth_credentials_store="file"'],
    {
      cwd: codexHome,
      env: {
        CODEX_HOME: codexHome,
        HOME: homedir(),
        NODE_ENV: process.env.NODE_ENV,
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        USERPROFILE: process.env.USERPROFILE,
      },
      stdio: ["pipe", "pipe", "ignore"],
    },
  );
  const lines = createInterface({ input: child.stdout });
  const pending = new Map<number, (error: Error | null, result?: unknown) => void>();
  let nextId = 0;
  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    lines.close();
    child.kill();
    for (const finish of pending.values()) finish(new Error("Codex 연결이 종료됐어요."));
    pending.clear();
    onClose?.();
  }

  child.on("error", close);
  child.on("exit", close);
  child.stdin.on("error", close);
  lines.on("line", (line) => {
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      return;
    }
    const parsed = RpcMessage.safeParse(raw);
    if (!parsed.success) return;
    const { id, method, result, error } = parsed.data;
    if (id !== undefined && method === undefined) {
      const finish = pending.get(id);
      pending.delete(id);
      finish?.(error ? new Error("Codex가 연결 요청을 처리하지 못했어요.") : null, result);
    }
    if (method === "account/login/completed") close();
  });

  function request(method: string, params?: Record<string, unknown>) {
    return new Promise<unknown>((resolve, reject) => {
      if (closed) {
        reject(new Error("Codex 연결이 종료됐어요."));
        return;
      }
      const id = ++nextId;
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error("Codex 연결 응답 시간이 초과됐어요."));
      }, 10_000);
      pending.set(id, (error, result) => {
        clearTimeout(timeout);
        if (error) reject(error);
        else resolve(result);
      });
      child.stdin.write(`${JSON.stringify({ id, method, params })}\n`);
    });
  }

  try {
    await request("initialize", {
      clientInfo: { name: "arch_campus_local", title: "arch-campus", version: "0.1.0" },
    });
    child.stdin.write('{"method":"initialized"}\n');
    return { request, close };
  } catch (error) {
    close();
    throw error;
  }
}

let activeLogin:
  | { ownerId: string; close: () => void; timeout: ReturnType<typeof setTimeout> }
  | undefined;

export async function getLocalChatGpt(ownerId: string) {
  const codex = await startCodex(ownerId);
  try {
    const { account } = AccountResult.parse(
      await codex.request("account/read", { refreshToken: false }),
    );
    if (account?.type !== "chatgpt") return { connected: false as const };

    const models = [];
    let cursor: string | undefined;
    for (let page = 0; page < 4; page++) {
      const list = ModelList.parse(
        await codex.request("model/list", { includeHidden: false, limit: 50, cursor }),
      );
      models.push(
        ...list.data
          .filter((model) => !model.hidden)
          .map(({ model, displayName, isDefault }) => ({
            id: model,
            name: displayName,
            isDefault,
          })),
      );
      if (!list.nextCursor || list.nextCursor === cursor) break;
      cursor = list.nextCursor;
    }
    return { connected: true as const, email: account.email, plan: account.planType, models };
  } finally {
    codex.close();
  }
}

export async function connectLocalChatGpt(ownerId: string) {
  if (activeLogin) throw new Error("이미 진행 중인 로그인을 완료하거나 취소해 주세요.");
  let connection: Awaited<ReturnType<typeof startCodex>> | undefined;
  const codex = await startCodex(ownerId, () => {
    if (connection && activeLogin?.close === connection.close) finishLogin(ownerId);
  });
  connection = codex;
  if (activeLogin) {
    codex.close();
    throw new Error("이미 진행 중인 로그인을 완료하거나 취소해 주세요.");
  }
  const login = {
    ownerId,
    close: codex.close,
    timeout: setTimeout(() => finishLogin(ownerId), 5 * 60 * 1000),
  };
  login.timeout.unref();
  activeLogin = login;
  try {
    const { authUrl } = LoginResult.parse(
      await codex.request("account/login/start", { type: "chatgpt" }),
    );
    const url = new URL(authUrl);
    if (url.protocol !== "https:" || !["auth.openai.com", "chatgpt.com"].includes(url.hostname)) {
      throw new Error("공식 ChatGPT 로그인 주소를 확인하지 못했어요.");
    }
    return url.href;
  } catch (error) {
    finishLogin(ownerId);
    throw error;
  }
}

export function finishLogin(ownerId: string) {
  if (activeLogin?.ownerId !== ownerId) return;
  const login = activeLogin;
  activeLogin = undefined;
  clearTimeout(login.timeout);
  login.close();
}

export async function disconnectLocalChatGpt(ownerId: string) {
  finishLogin(ownerId);
  const codex = await startCodex(ownerId);
  try {
    await codex.request("account/logout");
  } finally {
    codex.close();
  }
}
