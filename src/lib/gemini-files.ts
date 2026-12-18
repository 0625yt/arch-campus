import "server-only";

const API_BASE = "https://generativelanguage.googleapis.com";

export interface GeminiFile {
  /** "files/abc123" — used for status checks and deletion. */
  name: string;
  /** Full URI passed to the model as a file part. */
  uri: string;
  mimeType: string;
}

function apiKey(): string {
  const key = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
  if (!key)
    throw new Error("GOOGLE_GENERATIVE_AI_API_KEY가 설정되지 않아 받아쓰기를 할 수 없어요.");
  return key;
}

interface FileResource {
  name?: string;
  uri?: string;
  mimeType?: string;
  state?: "STATE_UNSPECIFIED" | "PROCESSING" | "ACTIVE" | "FAILED";
}

/**
 * Resumable upload (start + upload/finalize in one PUT). Files expire on Google's
 * side after 48 hours; callers still delete them as soon as transcription ends.
 */
export async function uploadGeminiFile(opts: {
  bytes: Uint8Array;
  mimeType: string;
  displayName: string;
  signal?: AbortSignal;
}): Promise<GeminiFile> {
  const key = apiKey();
  const start = await fetch(`${API_BASE}/upload/v1beta/files`, {
    method: "POST",
    signal: opts.signal,
    headers: {
      "x-goog-api-key": key,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(opts.bytes.byteLength),
      "X-Goog-Upload-Header-Content-Type": opts.mimeType,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: opts.displayName.slice(0, 100) } }),
  });
  const uploadUrl = start.headers.get("x-goog-upload-url");
  if (!start.ok || !uploadUrl) {
    throw new Error(`음성 파일 업로드를 시작하지 못했어요 (HTTP ${start.status}).`);
  }

  const done = await fetch(uploadUrl, {
    method: "POST",
    signal: opts.signal,
    headers: {
      "Content-Length": String(opts.bytes.byteLength),
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body: opts.bytes as unknown as BodyInit,
  });
  if (!done.ok) throw new Error(`음성 파일 업로드에 실패했어요 (HTTP ${done.status}).`);
  const json = (await done.json()) as { file?: FileResource };
  const file = json.file;
  if (!file?.name || !file.uri) {
    if (file?.name) await deleteGeminiFile(file.name);
    throw new Error("음성 파일 업로드 응답이 비어 있어요.");
  }
  let active: FileResource;
  try {
    active = await waitUntilActive(file, key, opts.signal);
  } catch (error) {
    // Do not leave the uploaded audio copy at Google when processing never starts.
    await deleteGeminiFile(file.name);
    throw error;
  }
  return { name: active.name ?? file.name, uri: active.uri ?? file.uri, mimeType: opts.mimeType };
}

async function waitUntilActive(
  file: FileResource,
  key: string,
  signal?: AbortSignal,
): Promise<FileResource> {
  let current = file;
  for (let attempt = 0; attempt < 30 && current.state === "PROCESSING"; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const res = await fetch(`${API_BASE}/v1beta/${current.name}`, {
      headers: { "x-goog-api-key": key },
      signal,
    });
    if (!res.ok) throw new Error(`음성 파일 상태를 확인하지 못했어요 (HTTP ${res.status}).`);
    current = (await res.json()) as FileResource;
  }
  if (current.state === "FAILED") throw new Error("Gemini가 음성 파일을 읽지 못했어요.");
  if (current.state === "PROCESSING") throw new Error("음성 파일 준비가 너무 오래 걸려요.");
  return current;
}

/** Best effort; Google deletes unused files after 48 hours anyway. */
export async function deleteGeminiFile(name: string): Promise<void> {
  if (!/^files\/[\w-]+$/.test(name)) return;
  try {
    const res = await fetch(`${API_BASE}/v1beta/${name}`, {
      method: "DELETE",
      headers: { "x-goog-api-key": apiKey() },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok && res.status !== 404) {
      console.warn("[gemini-files] delete rejected");
    }
  } catch {
    console.warn("[gemini-files] delete failed");
  }
}

/**
 * countTokens reports 32 audio tokens per second on every model (live check 2026-12-18:
 * 19,203 for 600 s), while generateContent bills about 25. Only the former measures length.
 */
export const GEMINI_COUNT_TOKENS_AUDIO_PER_SECOND = 32;

/**
 * Measures an uploaded file's real audio length with the free countTokens call, so a client
 * that under-declares the length cannot buy past the per-file cap. Returns null when Google
 * does not report audio tokens; callers then fall back to the declared length.
 */
export async function measureGeminiAudioSeconds(opts: {
  fileUri: string;
  mimeType: string;
  signal?: AbortSignal;
}): Promise<number | null> {
  try {
    const res = await fetch(`${API_BASE}/v1beta/models/gemini-3.5-flash-lite:countTokens`, {
      method: "POST",
      signal: opts.signal ?? AbortSignal.timeout(20_000),
      headers: { "x-goog-api-key": apiKey(), "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ fileData: { fileUri: opts.fileUri, mimeType: opts.mimeType } }],
          },
        ],
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      totalTokens?: number;
      promptTokensDetails?: { modality?: string; tokenCount?: number }[];
    };
    const audio = json.promptTokensDetails?.find((d) => d.modality === "AUDIO")?.tokenCount;
    const tokens = Number(audio ?? json.totalTokens);
    return Number.isFinite(tokens) && tokens > 0
      ? tokens / GEMINI_COUNT_TOKENS_AUDIO_PER_SECOND
      : null;
  } catch (error) {
    if (opts.signal?.aborted) throw error;
    return null;
  }
}
