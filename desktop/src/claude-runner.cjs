// Runs the student's own, unmodified Claude Code CLI on their computer.
//
// Terms this file is written to (https://code.claude.com/docs/en/legal-and-compliance):
// - The official `claude` binary is run as Anthropic publishes it. We never ship,
//   patch or wrap it, and never remove any of its sign-in methods.
// - Sign-in happens only through Anthropic's own flow (`claude auth login`, which
//   opens the browser). We never read, store or relay tokens, codes or passwords.
// - Usage is billed to the student's own Claude plan or API key. We do not pay
//   for, resell or route their usage.

const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const { mkdtemp, rm, writeFile } = require("node:fs/promises");
const { homedir, tmpdir, userInfo } = require("node:os");
const { join } = require("node:path");
const {
  buildPageImagesPrompt,
  buildStudyPrompt,
  checkPromptInput,
  MAX_PDF_PAGES_PER_RUN,
  pageImageName,
  PromptInputError,
} = require("./prompts.cjs");

const RUN_TIMEOUT_MS = 180_000;
const PROMPT_TIMEOUT_MS = 300_000;
/** Reading up to 10 image-heavy pages takes longer than answering about text. */
const PDF_RUN_TIMEOUT_MS = 300_000;
/** A 1024px JPEG page is well under 1 MB; anything bigger is not what the web app sends. */
const MAX_PAGE_IMAGE_BYTES = 4 * 1024 * 1024;
const STATUS_TIMEOUT_MS = 15_000;
const LOGIN_TIMEOUT_MS = 5 * 60_000;
const MAX_STDOUT_BYTES = 2 * 1024 * 1024;
const DEFAULT_MODEL = "sonnet";

/**
 * Model per task, to spend the student's own plan only where quality needs it.
 * Opus is never used. Answering one question about given material is light work
 * (Haiku). Summaries and quizzes over up to 60k characters need Sonnet-level
 * structure and distractor quality. Aliases follow the latest model of each tier.
 */
const TASK_MODEL = Object.freeze({
  ask: "haiku",
  summarize: "sonnet",
  quiz: "sonnet",
});

/** Model per tier for ready-made prompts from the web app. */
const TIER_MODEL = Object.freeze({ light: "haiku", standard: "sonnet" });

const ASSISTANT_PROMPT = "You are a study helper inside the arch-campus desktop app.";
const SYSTEM_PROMPT = `${ASSISTANT_PROMPT} Answer in Korean.`;
const JSON_SYSTEM_PROMPT = `${ASSISTANT_PROMPT} Reply with one JSON value only, no Markdown fence.`;

const ALLOWED_MODELS = new Set(["haiku", "sonnet"]);

/** Own keys only, so names like "constructor" or "__proto__" never reach --model. */
function modelForTask(task) {
  return typeof task === "string" && Object.hasOwn(TASK_MODEL, task)
    ? TASK_MODEL[task]
    : DEFAULT_MODEL;
}

function checkedModel(model) {
  if (!ALLOWED_MODELS.has(model)) throw new RunnerError("bad_model", "지원하지 않는 모델이에요.");
  return model;
}

class RunnerError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** Runs an input builder or check, turning its input errors into RunnerErrors. */
function checkedInput(build) {
  try {
    return build();
  } catch (error) {
    if (error instanceof PromptInputError) throw new RunnerError(error.code, error.message);
    throw error;
  }
}

/** Places the official installers and package managers put `claude`. */
function candidatePaths({ platform = process.platform, home = homedir(), env = process.env } = {}) {
  if (platform === "win32") {
    const appData = env.APPDATA ?? join(home, "AppData", "Roaming");
    const localAppData = env.LOCALAPPDATA ?? join(home, "AppData", "Local");
    return [
      join(home, ".local", "bin", "claude.exe"),
      join(localAppData, "Programs", "claude", "claude.exe"),
      join(appData, "npm", "claude.cmd"),
    ];
  }
  return [
    join(home, ".local", "bin", "claude"),
    join(home, ".claude", "local", "claude"),
    "/opt/homebrew/bin/claude",
    "/usr/local/bin/claude",
    join(home, ".npm-global", "bin", "claude"),
    "/usr/bin/claude",
  ];
}

/**
 * Reads stdout up to `limit` bytes. Past the limit the process is stopped.
 * `deadlineMs` settles the read even if a stuck process never closes its pipe.
 */
function collect(child, limit, deadlineMs) {
  return new Promise((resolve) => {
    let size = 0;
    let settled = false;
    const chunks = [];
    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadline);
      resolve({ code, stdout: Buffer.concat(chunks).toString("utf8"), truncated: size > limit });
    };
    const deadline = deadlineMs ? setTimeout(() => finish(-1), deadlineMs) : null;
    child.stdout.on("data", (chunk) => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk);
      else killTree(child);
    });
    child.on("close", (code) => finish(code));
    child.on("error", () => finish(-1));
  });
}

/** On Windows a .cmd runs under cmd.exe, so kill the whole process tree. */
function killTree(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  // Started with detached: true on macOS/Linux: stop its whole process group.
  if (child.archGroup && child.pid && process.platform !== "win32") {
    try {
      process.kill(-child.pid, "SIGTERM");
      return;
    } catch {
      // Group already gone; fall through to the child itself.
    }
  }
  if (process.platform === "win32" && child.pid) {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }).on(
      "error",
      () => child.kill(),
    );
    return;
  }
  child.kill();
}

/** Apps opened from Finder do not inherit the shell PATH, so ask a login shell. */
async function fromLoginShell(
  { platform = process.platform, env = process.env } = {},
  name = "claude",
) {
  if (platform === "win32") return fromWhere(name);
  const shell = env.SHELL || (platform === "darwin" ? "/bin/zsh" : "/bin/sh");
  // `name` is a fixed program name from our code (claude, codex), never student input.
  const child = spawn(shell, ["-lc", `command -v ${name}`], {
    stdio: ["ignore", "pipe", "ignore"],
  });
  const timer = setTimeout(() => child.kill(), 5_000);
  const { code, stdout } = await collect(child, 4096);
  clearTimeout(timer);
  const found = stdout.trim().split("\n").pop()?.trim();
  return code === 0 && found?.startsWith("/") ? found : null;
}

/** Windows: ask `where` for a program found only on PATH (pnpm, yarn, scoop). */
async function fromWhere(name = "claude") {
  // "$PATH:" limits the search to PATH; plain `where` also looks in the current folder.
  const child = spawn("where", [`$PATH:${name}`], {
    stdio: ["ignore", "pipe", "ignore"],
    windowsHide: true,
  });
  const timer = setTimeout(() => child.kill(), 5_000);
  const { code, stdout } = await collect(child, 4096);
  clearTimeout(timer);
  if (code !== 0) return null;
  const found = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return (
    found.find((line) => /\.exe$/i.test(line)) ?? found.find((line) => /\.cmd$/i.test(line)) ?? null
  );
}

async function findClaude(options = {}) {
  const override = (options.env ?? process.env).ARCH_CLAUDE_PATH;
  const fixed = [override, ...(options.candidates ?? candidatePaths(options))].filter(Boolean);
  const path = fixed.find((candidate) => existsSync(candidate)) ?? (await fromLoginShell(options));
  if (!path) return null;
  // npm's claude.cmd needs cmd.exe. Every argument we pass is a fixed ASCII flag
  // and student text goes over stdin, so the shell never sees student input.
  return { path, needsShell: /\.cmd$/i.test(path) };
}

/** Claude Code reads the login from the Keychain by user name, so make sure USER is set. */
function claudeEnv(env = process.env) {
  if (env.USER || process.platform === "win32") return env;
  try {
    return { ...env, USER: userInfo().username };
  } catch {
    return env;
  }
}

/**
 * cmd.exe drops empty arguments, splits on spaces and treats & | < > ^ ( ) as syntax;
 * quote our fixed flags and paths for it. Student text never goes through here.
 */
function quoteForCmd(arg) {
  return arg === "" || /[\s&|<>^(),;=!]/.test(arg) ? `"${arg}"` : arg;
}

function spawnClaude(bin, args, { cwd, timeoutMs }) {
  const command = bin.needsShell ? quoteForCmd(bin.path) : bin.path;
  const finalArgs = bin.needsShell ? args.map(quoteForCmd) : args;
  const child = spawn(command, finalArgs, {
    cwd,
    env: claudeEnv(),
    shell: bin.needsShell,
    windowsHide: true,
    stdio: ["pipe", "pipe", "ignore"],
  });
  child.on("error", () => {});
  child.stdin.on("error", () => {});
  const timer = setTimeout(() => killTree(child), timeoutMs);
  child.on("close", () => clearTimeout(timer));
  return child;
}

/** `claude auth status` prints pretty JSON over many lines; `-p --output-format json` prints one line. */
function parseJsonOutput(stdout) {
  try {
    return JSON.parse(stdout.trim());
  } catch {
    return lastJsonLine(stdout);
  }
}

function lastJsonLine(stdout) {
  const lines = stdout.trim().split("\n").reverse();
  for (const line of lines) {
    try {
      return JSON.parse(line);
    } catch {}
  }
  return null;
}

/**
 * @returns {Promise<{installed: false} | {installed: true, loggedIn: boolean, authMethod: string, apiKeySource?: string}>}
 */
async function getStatus(options = {}) {
  const bin = options.bin ?? (await findClaude(options));
  if (!bin) return { installed: false };
  const child = spawnClaude(bin, ["auth", "status"], {
    cwd: homedir(),
    timeoutMs: STATUS_TIMEOUT_MS,
  });
  child.stdin.end();
  const { stdout } = await collect(child, 64 * 1024, STATUS_TIMEOUT_MS + 5_000);
  const status = parseJsonOutput(stdout);
  return {
    installed: true,
    loggedIn: status?.loggedIn === true,
    authMethod: typeof status?.authMethod === "string" ? status.authMethod : "none",
    // Our runs ignore settings files, so a key from a settings apiKeyHelper is not the one billed.
    ...(typeof status?.apiKeySource === "string" ? { apiKeySource: status.apiKeySource } : {}),
  };
}

/**
 * Starts Anthropic's own browser sign-in. We do not read what it prints beyond
 * waiting for it to finish; the student completes sign-in in their browser.
 */
let loginChild = null;
const RESERVED = Symbol("reserved");

async function startLogin(options = {}) {
  if (loginChild) return { started: false };
  loginChild = RESERVED; // hold the slot while we look for claude
  let bin;
  try {
    bin = options.bin ?? (await findClaude(options));
  } finally {
    if (!bin) loginChild = null;
  }
  if (!bin) throw new RunnerError("not_installed", "Claude Code가 설치되어 있지 않아요.");
  const child = spawnClaude(bin, ["auth", "login", "--claudeai"], {
    cwd: homedir(),
    timeoutMs: LOGIN_TIMEOUT_MS,
  });
  // Leave stdin open: closing it would make the CLI give up while the browser is open.
  child.stdout.resume();
  loginChild = child;
  const clear = () => {
    if (loginChild === child) loginChild = null;
  };
  child.on("close", clear);
  child.on("error", clear);
  return { started: true };
}

/** Called when the app quits, so no sign-in process is left behind. */
function stopLogin() {
  if (loginChild && loginChild !== RESERVED) killTree(loginChild);
  loginChild = null;
}

function classifyFailure(result) {
  const text = String(result?.result ?? "");
  if (/output token (maximum|limit)|max_output_tokens/i.test(text)) {
    return new RunnerError("too_large", "답이 너무 길어요. 자료를 나눠서 다시 시도해 주세요.");
  }
  if (/sign(ed)? in|log ?in|authenticat|\/login/i.test(text)) {
    return new RunnerError("login_required", "Claude에 로그인한 뒤 다시 시도해 주세요.");
  }
  if (/usage limit|rate limit|limit reached|사용량/i.test(text)) {
    return new RunnerError(
      "limit_reached",
      "내 Claude 요금제 사용량을 다 썼어요. 한도가 풀리면 다시 시도해 주세요.",
    );
  }
  return new RunnerError(
    "run_failed",
    "Claude가 답을 만들지 못했어요. 잠시 후 다시 시도해 주세요.",
  );
}

/** Flags that turn Claude Code into a plain question-and-answer call. */
function studyArgs(model = DEFAULT_MODEL, systemPrompt = SYSTEM_PROMPT) {
  return [
    "-p",
    "--output-format",
    "json",
    "--model",
    model,
    // No built-in tools: it cannot read files, run commands or browse.
    "--tools",
    "",
    // Ignore the student's own MCP servers, settings, hooks and CLAUDE.md files.
    "--strict-mcp-config",
    "--setting-sources",
    "",
    "--no-session-persistence",
    "--system-prompt",
    systemPrompt,
  ];
}

/**
 * The one path every Claude run takes: find the CLI, run it in a new folder holding only
 * `files`, read the answer. `args` replaces the plain question-and-answer flags.
 */
async function execute(prompt, { model, systemPrompt, args, files = [], timeoutMs }, options) {
  const bin = options.bin ?? (await findClaude(options));
  if (!bin) throw new RunnerError("not_installed", "Claude Code가 설치되어 있지 않아요.");
  if (options.signal?.aborted) throw new RunnerError("cancelled", "취소했어요.");

  // An empty folder, so Claude Code finds no project files or CLAUDE.md.
  const cwd = await mkdtemp(join(tmpdir(), "arch-campus-ai-"));
  try {
    for (const { name, bytes } of files) await writeFile(join(cwd, name), bytes);
    const child = spawnClaude(bin, args ?? studyArgs(checkedModel(model), systemPrompt), {
      cwd,
      timeoutMs,
    });
    child.on("error", () => {});
    const collected = collect(child, MAX_STDOUT_BYTES, timeoutMs + 10_000);
    // Cancel may have come while we were still finding claude or making the folder.
    if (options.signal?.aborted) killTree(child);
    else options.signal?.addEventListener("abort", () => killTree(child), { once: true });
    child.stdin.end(prompt);

    const { stdout, truncated } = await collected;
    if (options.signal?.aborted) throw new RunnerError("cancelled", "취소했어요.");
    if (truncated)
      throw new RunnerError("too_large", "답이 너무 길어요. 자료를 나눠서 다시 시도해 주세요.");

    const result = parseJsonOutput(stdout);
    if (!result) {
      throw new RunnerError(
        "run_failed",
        "Claude Code가 응답하지 않았어요. 시간이 너무 오래 걸렸거나 실행이 중단됐어요.",
      );
    }
    if (result.is_error || typeof result.result !== "string") throw classifyFailure(result);
    return {
      text: result.result,
      durationMs: typeof result.duration_ms === "number" ? result.duration_ms : null,
    };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

/**
 * Models the web app may ask for. Measured 2026-12-11 on Discrete Math PDFs: Haiku on
 * 768px page images matched Sonnet's text (0.96-0.98 similarity) at about 1/15-1/20
 * of the cost, so Haiku reads first and Sonnet re-reads only weak pages.
 */
const PDF_READ_MODELS = new Set(["haiku", "sonnet"]);

/**
 * Flags for reading one PDF: the Read tool only, and nothing that needs approval.
 * Reads inside the working folder need no approval; reads anywhere else do, and
 * --permission-mode dontAsk denies every approval. There is deliberately no
 * --allowedTools entry: a bare "Read" allow rule would approve reads of any path.
 * So Claude can read the page images in the empty temp folder and nothing else.
 */
function pdfReadArgs(model = "haiku") {
  if (!PDF_READ_MODELS.has(model))
    throw new RunnerError("bad_model", "읽기 모델이 올바르지 않아요.");
  return [
    "-p",
    "--output-format",
    "json",
    "--model",
    model,
    "--tools",
    "Read",
    "--permission-mode",
    "dontAsk",
    "--strict-mcp-config",
    "--setting-sources",
    "",
    "--no-session-persistence",
    "--system-prompt",
    "You transcribe page images of one PDF for the arch-campus desktop app. Read only the files you are told to read. Answer in Korean.",
  ];
}

function toBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return null;
}

/**
 * Transcribes up to 10 page images of a PDF with the student's own Claude.
 * The web app renders each page to a JPEG; N is the page number in the original PDF.
 * @param {{pages: Array<{page: number, image: Uint8Array|ArrayBuffer}>, model?: "haiku"|"sonnet"}} input
 * @returns {Promise<{text: string, durationMs: number|null}>}
 */
async function runPdfRead(input, options = {}) {
  const model = input?.model ?? "haiku";
  const args = pdfReadArgs(model);
  const pages = Array.isArray(input?.pages) ? input.pages : null;
  if (!pages || pages.length === 0) throw new RunnerError("empty_material", "읽을 쪽이 없어요.");
  if (pages.length > MAX_PDF_PAGES_PER_RUN) {
    throw new RunnerError("too_many_pages", "한 번에 10쪽까지만 읽을 수 있어요.");
  }
  const images = pages.map((entry) => {
    const bytes = toBytes(entry?.image);
    if (!bytes || bytes.byteLength === 0) {
      throw new RunnerError("empty_material", "쪽 이미지가 비어 있어요.");
    }
    if (bytes.byteLength > MAX_PAGE_IMAGE_BYTES) {
      throw new RunnerError("too_large", "쪽 이미지가 너무 커요.");
    }
    // JPEG magic: only images reach Claude Code's Read tool.
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
      throw new RunnerError("bad_file", "쪽 이미지가 JPEG가 아니에요.");
    }
    return bytes;
  });
  const numbers = pages.map((entry) => entry?.page);
  const prompt = checkedInput(() => buildPageImagesPrompt(numbers));

  return execute(
    prompt,
    {
      args,
      files: images.map((bytes, i) => ({ name: pageImageName(numbers[i]), bytes })),
      timeoutMs: options.timeoutMs ?? PDF_RUN_TIMEOUT_MS,
    },
    options,
  );
}

/**
 * @param {{task: string, material: string, question?: string}} input
 * @returns {Promise<{text: string, durationMs: number|null}>}
 */
async function runStudyTask(input, options = {}) {
  const prompt = checkedInput(() => buildStudyPrompt(input));
  return execute(
    prompt,
    {
      model: options.model ?? modelForTask(input.task),
      systemPrompt: SYSTEM_PROMPT,
      timeoutMs: options.timeoutMs ?? RUN_TIMEOUT_MS,
    },
    options,
  );
}

/**
 * Runs a complete prompt built by the arch-campus web app.
 * @param {{prompt: string, tier?: "light"|"standard", json?: boolean}} input
 * @returns {Promise<{text: string, durationMs: number|null}>}
 */
async function runPrompt(input, options = {}) {
  const { prompt, tier, json } = checkedInput(() => checkPromptInput(input));
  return execute(
    prompt,
    {
      model: TIER_MODEL[tier],
      systemPrompt: json ? JSON_SYSTEM_PROMPT : SYSTEM_PROMPT,
      timeoutMs: options.timeoutMs ?? PROMPT_TIMEOUT_MS,
    },
    options,
  );
}

module.exports = {
  MAX_PDF_PAGES_PER_RUN,
  pdfReadArgs,
  runPdfRead,
  RunnerError,
  collect,
  killTree,
  fromLoginShell,
  parseJsonOutput,
  candidatePaths,
  findClaude,
  getStatus,
  startLogin,
  stopLogin,
  runStudyTask,
  runPrompt,
  checkedInput,
  PROMPT_TIMEOUT_MS,
  JSON_SYSTEM_PROMPT,
  studyArgs,
  modelForTask,
  TASK_MODEL,
  classifyFailure,
  quoteForCmd,
};
