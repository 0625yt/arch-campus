// Calls Google's Gemini API with the student's own API key, from their computer.
//
// Why a key and not a Google sign-in: Google's Gemini CLI terms say other tools
// must not use the CLI's Google sign-in, and the supported way is an AI Studio or
// Vertex AI API key (https://geminicli.com/docs/resources/faq/). AI Studio keys
// are free to create.
//
// - The key is stored only on this computer, encrypted with the OS keychain
//   (Electron safeStorage). It is never sent to arch-campus servers, never
//   returned to the web page, and never logged.
// - Requests go straight from this computer to generativelanguage.googleapis.com.

const { readFile, writeFile, rename, rm, mkdir } = require("node:fs/promises");
const { join, dirname } = require("node:path");
const { buildStudyPrompt, checkPromptInput } = require("./prompts.cjs");
const {
  RunnerError,
  checkedInput,
  PROMPT_TIMEOUT_MS,
  JSON_SYSTEM_PROMPT,
} = require("./claude-runner.cjs");

const API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const RUN_TIMEOUT_MS = 180_000;
const CHECK_TIMEOUT_MS = 15_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const KEY_PATTERN = /^AIza[0-9A-Za-z_-]{35}$/;

/**
 * Light model for one question, Gemini 4 Hydrogen for summaries and quizzes: from 2027-01-01
 * it costs the same as 3.6 Flash, scores higher and has a free tier for students' own keys.
 */
const TASK_MODEL = Object.freeze({
  ask: "gemini-3.5-flash-lite",
  summarize: "gemini-4-hydrogen",
  quiz: "gemini-4-hydrogen",
});
/** A ready-made prompt borrows the model of the matching study task. */
const TIER_MODEL = Object.freeze({ light: TASK_MODEL.ask, standard: TASK_MODEL.quiz });
/** Room for about 30k tokens of Korean JSON; thinking tokens count against it too. */
const PROMPT_MAX_OUTPUT_TOKENS = 65_536;
/** Hydrogen defaults to high thinking, billed to the student as output; medium is enough here. */
function generationConfigFor(model) {
  return model.startsWith("gemini-4-")
    ? { maxOutputTokens: 16384, thinkingConfig: { thinkingLevel: "medium" } }
    : { maxOutputTokens: 8192 };
}
/** Google's moving alias, used once if a pinned model is not offered to this key. */
const FALLBACK_MODEL = "gemini-flash-latest";

const SYSTEM_PROMPT =
  "You are a study helper inside the arch-campus desktop app. Answer in Korean.";

function modelForTask(task) {
  return typeof task === "string" && Object.hasOwn(TASK_MODEL, task)
    ? TASK_MODEL[task]
    : TASK_MODEL.summarize;
}

function isKeyShaped(key) {
  return typeof key === "string" && KEY_PATTERN.test(key);
}

/**
 * Encrypted key file under the app's userData. `crypto` is Electron's safeStorage
 * (passed in so tests can use a stand-in).
 */
function createKeyStore({ dir, crypto }) {
  const file = join(dir, "ai-keys", "gemini.bin");
  // Saves and clears run one after another, so a slow save cannot undo a later clear.
  let queue = Promise.resolve();
  // Bumped by every clear, so a save that started before a clear never lands after it.
  let generation = 0;
  const inOrder = (task) => {
    const next = queue.then(task, task);
    queue = next.catch(() => {});
    return next;
  };
  return {
    async load() {
      let raw;
      try {
        raw = await readFile(file);
      } catch {
        return null;
      }
      try {
        const key = crypto.decryptString(raw);
        return isKeyShaped(key) ? key : null;
      } catch {
        return null;
      }
    },
    generation: () => generation,
    save: (key, expected = generation) =>
      inOrder(async () => {
        if (expected !== generation) return false;
        // On Linux without a keyring Electron falls back to a fixed password: not real encryption.
        const backend =
          process.platform === "linux" && typeof crypto.getSelectedStorageBackend === "function"
            ? crypto.getSelectedStorageBackend()
            : null;
        if (!crypto.isEncryptionAvailable() || backend === "basic_text") {
          throw new RunnerError(
            "no_encryption",
            "이 컴퓨터에서는 키를 안전하게 저장할 수 없어요. 운영체제 키체인을 켠 뒤 다시 시도해 주세요.",
          );
        }
        await mkdir(dirname(file), { recursive: true, mode: 0o700 });
        // Write then rename, so a crash never leaves half a key file.
        const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
        await writeFile(temp, crypto.encryptString(key), { mode: 0o600, flag: "wx" });
        await rename(temp, file);
        return true;
      }),
    remove: () => {
      generation++;
      return inOrder(() => rm(file, { force: true }));
    },
  };
}

/** Joins an outer cancel signal with a timeout. */
function withTimeout(signal, ms) {
  const timeout = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function readCapped(response) {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new RunnerError("too_large", "답이 너무 길어요. 자료를 나눠서 다시 시도해 주세요.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function failureFor(status, body) {
  const reason = String(body?.error?.status ?? "");
  const message = String(body?.error?.message ?? "");
  // Structured codes first: a 429 whose message mentions "API key" is still a limit.
  if (status === 429 || reason === "RESOURCE_EXHAUSTED") {
    return new RunnerError(
      "limit_reached",
      "내 Gemini API 사용 한도를 다 썼어요. 잠시 뒤 다시 시도하거나 AI Studio에서 한도를 확인해 주세요.",
    );
  }
  if (
    status === 401 ||
    status === 403 ||
    reason === "PERMISSION_DENIED" ||
    reason === "UNAUTHENTICATED" ||
    (status === 400 && /api key/i.test(message))
  ) {
    return new RunnerError(
      "login_required",
      "Gemini API 키가 맞지 않거나 사용이 막혔어요. 키를 다시 넣어 주세요.",
    );
  }
  return new RunnerError(
    "run_failed",
    "Gemini가 답을 만들지 못했어요. 잠시 후 다시 시도해 주세요.",
  );
}

/** Asks Google whether the key works, with the cheapest call there is (list one model). */
async function checkKey(key, { fetchImpl = fetch } = {}) {
  if (!isKeyShaped(key)) {
    throw new RunnerError(
      "bad_key",
      "Gemini API 키 모양이 아니에요. AI Studio에서 받은 'AIza'로 시작하는 키를 넣어 주세요.",
    );
  }
  let response;
  try {
    response = await fetchImpl(`${API_BASE}/models?pageSize=1`, {
      headers: { "x-goog-api-key": key },
      // Never follow a redirect: it would carry the key to another address.
      redirect: "error",
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
  } catch (error) {
    if (error?.name === "TimeoutError") {
      throw new RunnerError("timeout", "Google이 너무 늦게 답해요. 잠시 후 다시 시도해 주세요.");
    }
    throw new RunnerError("network", "Google에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.");
  }
  if (response.ok) return true;
  const body = parseJson(await readCapped(response).catch(() => ""));
  if (response.status === 400 || response.status === 401 || response.status === 403) {
    throw new RunnerError(
      "bad_key",
      "Google이 이 키를 받아 주지 않았어요. 키를 다시 확인해 주세요.",
    );
  }
  throw failureFor(response.status, body);
}

/**
 * @returns {Promise<{installed: true, loggedIn: boolean, authMethod: string}>}
 * "installed" is always true: nothing needs installing, only a key.
 */
async function getStatus({ store }) {
  const key = await store.load();
  return { installed: true, loggedIn: key !== null, authMethod: key ? "api_key" : "none" };
}

/**
 * Checks the key with Google, then stores it unless the student cleared the key
 * or gave up (`stillWanted`) while the check was running.
 */
async function saveKey(rawKey, { store, fetchImpl, stillWanted = () => true } = {}) {
  const key = typeof rawKey === "string" ? rawKey.trim() : "";
  const before = store.generation ? store.generation() : undefined;
  await checkKey(key, { fetchImpl });
  if (!stillWanted()) return { saved: false };
  const saved = await store.save(key, before);
  return { saved: saved !== false };
}

async function generate(key, model, prompt, { signal, fetchImpl = fetch, timeoutMs, request }) {
  // One deadline for the whole call, body included.
  const deadline = withTimeout(signal, timeoutMs);
  try {
    const response = await fetchImpl(
      `${API_BASE}/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: request.systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { ...generationConfigFor(model), ...request.config },
        }),
        // Never follow a redirect: it would carry the key and the material elsewhere.
        redirect: "error",
        signal: deadline,
      },
    );
    const body = parseJson(await readCapped(response));
    return { status: response.status, ok: response.ok, body };
  } catch (error) {
    if (error instanceof RunnerError) throw error;
    if (signal?.aborted) throw new RunnerError("cancelled", "취소했어요.");
    if (deadline.aborted || error?.name === "TimeoutError") {
      throw new RunnerError("timeout", "Gemini가 너무 오래 걸려서 멈췄어요. 다시 시도해 주세요.");
    }
    throw new RunnerError("network", "Google에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.");
  }
}

function answerText(body) {
  const candidate = body?.candidates?.[0];
  const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
  // Thought summaries, if a model sends them, are not part of the answer.
  const text = parts
    .filter((part) => typeof part?.text === "string" && part.thought !== true)
    .map((part) => part.text)
    .join("")
    .trim();
  return { text, finishReason: candidate?.finishReason ?? body?.promptFeedback?.blockReason };
}

/** The one path every Gemini run takes. */
async function execute(prompt, { model, request }, { store, signal, fetchImpl, timeoutMs }) {
  const key = await store.load();
  if (!key) throw new RunnerError("login_required", "먼저 내 Gemini API 키를 넣어 주세요.");
  if (signal?.aborted) throw new RunnerError("cancelled", "취소했어요.");

  const started = Date.now();
  let result = await generate(key, model, prompt, { signal, fetchImpl, timeoutMs, request });
  if (result.status === 404) {
    // The fallback gets only what is left of the same time budget.
    const left = Math.max(1_000, timeoutMs - (Date.now() - started));
    result = await generate(key, FALLBACK_MODEL, prompt, {
      signal,
      fetchImpl,
      timeoutMs: left,
      request,
    });
  }
  if (signal?.aborted) throw new RunnerError("cancelled", "취소했어요.");
  if (!result.ok) throw failureFor(result.status, result.body);

  const { text, finishReason } = answerText(result.body);
  if (request.rejectTruncated && finishReason === "MAX_TOKENS") {
    throw new RunnerError("too_large", "답이 너무 길어요. 자료를 나눠서 다시 시도해 주세요.");
  }
  if (!text) {
    if (
      finishReason === "SAFETY" ||
      finishReason === "BLOCKLIST" ||
      finishReason === "PROHIBITED_CONTENT"
    ) {
      throw new RunnerError(
        "blocked",
        "Gemini가 이 자료로는 답하지 않았어요. 다른 자료로 시도해 주세요.",
      );
    }
    throw new RunnerError("run_failed", "Gemini가 빈 답을 보냈어요. 다시 시도해 주세요.");
  }
  return { text, durationMs: Date.now() - started };
}

/**
 * @param {{task: string, material: string, question?: string}} input
 * @returns {Promise<{text: string, durationMs: number|null}>}
 */
async function runStudyTask(input, { store, signal, fetchImpl, timeoutMs = RUN_TIMEOUT_MS } = {}) {
  const prompt = checkedInput(() => buildStudyPrompt(input));
  return execute(
    prompt,
    { model: modelForTask(input.task), request: { systemPrompt: SYSTEM_PROMPT } },
    { store, signal, fetchImpl, timeoutMs },
  );
}

/**
 * Runs a complete prompt built by the arch-campus web app. A cut-off answer is an
 * error here, because half of a JSON value is of no use to the page.
 * @param {{prompt: string, tier?: "light"|"standard", json?: boolean}} input
 * @returns {Promise<{text: string, durationMs: number|null}>}
 */
async function runPrompt(input, { store, signal, fetchImpl, timeoutMs = PROMPT_TIMEOUT_MS } = {}) {
  const { prompt, tier, json } = checkedInput(() => checkPromptInput(input));
  const request = {
    systemPrompt: json ? JSON_SYSTEM_PROMPT : SYSTEM_PROMPT,
    config: {
      maxOutputTokens: PROMPT_MAX_OUTPUT_TOKENS,
      ...(json ? { responseMimeType: "application/json" } : {}),
    },
    rejectTruncated: true,
  };
  return execute(
    prompt,
    { model: TIER_MODEL[tier], request },
    { store, signal, fetchImpl, timeoutMs },
  );
}

module.exports = {
  TASK_MODEL,
  FALLBACK_MODEL,
  isKeyShaped,
  createKeyStore,
  checkKey,
  saveKey,
  getStatus,
  runStudyTask,
  runPrompt,
  modelForTask,
  answerText,
};
