// Runs the student's own, unmodified OpenAI Codex CLI on their computer, signed in
// with their own ChatGPT account (or their own OpenAI API key).
//
// Rules this file is written to:
// - The official `codex` binary is run as OpenAI publishes it. We never ship,
//   patch or wrap it.
// - Sign-in happens only through OpenAI's own flow (`codex login`, which opens the
//   browser). We never read, store or relay tokens, codes or passwords, and never
//   touch $CODEX_HOME/auth.json.
// - Usage is billed to the student's own ChatGPT plan or API key. We do not pay
//   for, resell or route their usage.
// - Codex is an agent. For study help we switch off everything that acts on the
//   computer: shell, apps, plugins, hooks, browser and computer use, web search.
//   It runs read-only in an empty folder and ignores the student's config.toml,
//   so their MCP servers and rules are not loaded.

const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const { mkdtemp, realpath, rm } = require("node:fs/promises");
const { homedir, tmpdir } = require("node:os");
const { join } = require("node:path");
const { buildStudyPrompt, checkPromptInput } = require("./prompts.cjs");
const {
  RunnerError,
  collect,
  killTree,
  fromLoginShell,
  quoteForCmd,
  checkedInput,
  PROMPT_TIMEOUT_MS,
} = require("./claude-runner.cjs");

const RUN_TIMEOUT_MS = 240_000;
const STATUS_TIMEOUT_MS = 15_000;
const PROBE_TIMEOUT_MS = 15_000;
const LOGIN_TIMEOUT_MS = 5 * 60_000;
const MAX_ANSWER_BYTES = 2 * 1024 * 1024;
const MAX_STDERR_BYTES = 64 * 1024;

/**
 * Reasoning effort per task. We leave the model to Codex's default for the
 * student's plan, so we never pick one their plan does not include.
 */
const TASK_EFFORT = Object.freeze({
  ask: "low",
  summarize: "medium",
  quiz: "medium",
});

/** A ready-made prompt borrows the effort of the matching study task. */
const TIER_EFFORT = Object.freeze({ light: TASK_EFFORT.ask, standard: TASK_EFFORT.quiz });

/** Flags our run depends on. An older Codex without them must be updated first. */
const REQUIRED_EXEC_FLAGS = Object.freeze([
  "--skip-git-repo-check",
  "--ephemeral",
  "--ignore-user-config",
  "--sandbox",
  "--disable",
]);

/** Features that let Codex act beyond answering. Each is turned off when this Codex knows it. */
const OFF_FEATURES = Object.freeze([
  "shell_tool",
  "unified_exec",
  "apps",
  "plugins",
  "hooks",
  "multi_agent",
  "browser_use",
  "browser_use_external",
  "in_app_browser",
  "computer_use",
  "image_generation",
  "view_image",
  "goals",
  "tool_suggest",
  "shell_snapshot",
]);

/** These must exist and be turned off, or we refuse to run. */
const MUST_DISABLE = Object.freeze(["shell_tool"]);

function effortForTask(task) {
  return typeof task === "string" && Object.hasOwn(TASK_EFFORT, task)
    ? TASK_EFFORT[task]
    : "medium";
}

/** Places the official installers and package managers put `codex`. */
function candidatePaths({ platform = process.platform, home = homedir(), env = process.env } = {}) {
  if (platform === "win32") {
    const appData = env.APPDATA ?? join(home, "AppData", "Roaming");
    return [join(appData, "npm", "codex.cmd")];
  }
  return [
    "/opt/homebrew/bin/codex",
    "/usr/local/bin/codex",
    join(home, ".npm-global", "bin", "codex"),
    join(home, ".local", "bin", "codex"),
    "/usr/bin/codex",
  ];
}

async function findCodex(options = {}) {
  const override = (options.env ?? process.env).ARCH_CODEX_PATH;
  const fixed = [override, ...candidatePaths(options)].filter(Boolean);
  const path =
    fixed.find((candidate) => existsSync(candidate)) ?? (await fromLoginShell(options, "codex"));
  if (!path) return null;
  // Key the capability cache to the real file, not a link that could be swapped.
  const real = await realpath(path).catch(() => path);
  // npm's codex.cmd needs cmd.exe. Every argument we pass is a fixed ASCII flag or
  // a path we made; student text goes over stdin, so the shell never sees it.
  return { path: real, needsShell: /\.cmd$/i.test(real) };
}

/**
 * Variables that would point Codex at another executor, server or config. The
 * student's sign-in stays where Codex keeps it ($CODEX_HOME), which we keep.
 */
const DROPPED_ENV = /^(CODEX_(?!HOME$)|OPENAI_BASE_URL$|OPENAI_API_BASE$)/i; // Windows names ignore case

function codexEnv(env = process.env) {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !DROPPED_ENV.test(name)));
}

function spawnCodex(bin, args, { cwd, timeoutMs, stdin = "pipe" }) {
  const command = bin.needsShell ? quoteForCmd(bin.path) : bin.path;
  const finalArgs = bin.needsShell ? args.map(quoteForCmd) : args;
  const group = process.platform !== "win32";
  const child = spawn(command, finalArgs, {
    cwd,
    env: codexEnv(),
    shell: bin.needsShell,
    windowsHide: true,
    // Its own process group, so cancel also stops the native binary npm's shim starts.
    detached: group,
    stdio: [stdin, "pipe", "pipe"],
  });
  child.archGroup = group;
  child.on("error", () => {});
  child.stdin?.on("error", () => {});
  const timer = setTimeout(() => killTree(child), timeoutMs);
  child.on("close", () => clearTimeout(timer));
  return child;
}

/** Reads stdout and stderr together, each capped; settles even if the pipe never closes. */
function collectBoth(child, limit, deadlineMs, { keepTail = false } = {}) {
  const errChunks = [];
  let errSize = 0;
  child.stderr.on("data", (chunk) => {
    errSize += chunk.length;
    if (keepTail) {
      // A long echoed prompt must not push Codex's closing error lines out.
      errChunks.push(chunk);
      while (errSize - errChunks[0].length >= MAX_STDERR_BYTES) errSize -= errChunks.shift().length;
    } else if (errSize <= MAX_STDERR_BYTES) errChunks.push(chunk);
  });
  return collect(child, limit, deadlineMs).then((out) => ({
    ...out,
    stderr: Buffer.concat(errChunks).toString("utf8"),
  }));
}

async function runSmall(bin, args, timeoutMs) {
  const child = spawnCodex(bin, args, { cwd: homedir(), timeoutMs, stdin: "ignore" });
  return collectBoth(child, 256 * 1024, timeoutMs + 5_000);
}

/**
 * What this Codex supports, asked once per binary: its `exec` flags and its
 * feature names. Unknown `--disable` names make Codex exit, so we only pass
 * names it lists.
 */
const probes = new Map();

async function probe(bin) {
  const key = bin.path;
  if (!probes.has(key)) {
    const pending = (async () => {
      const help = await runSmall(bin, ["exec", "--help"], PROBE_TIMEOUT_MS);
      const helpText = `${help.stdout}\n${help.stderr}`;
      // No help at all (still installing, timed out): ask again next time, don't call it old.
      if (help.code !== 0 || !helpText.includes("exec")) throw new Error("probe failed");
      const missing = REQUIRED_EXEC_FLAGS.filter((flag) => !helpText.includes(flag));
      const list = await runSmall(bin, ["features", "list"], PROBE_TIMEOUT_MS);
      if (list.code !== 0) throw new Error("probe failed");
      const known = new Set(
        list.stdout
          .split(/\r?\n/)
          .map((line) => line.trim().split(/\s+/)[0])
          .filter((name) => /^[a-z0-9_]+$/.test(name ?? "")),
      );
      return { missing, known };
    })();
    probes.set(key, pending);
    // A failed probe (Codex still installing, killed) is asked again next time.
    pending.catch(() => probes.delete(key));
  }
  return probes.get(key);
}

/**
 * System and company-managed Codex config can add MCP servers or loosen the
 * sandbox in ways our flags cannot undo (tables are merged, requirements win).
 * Student laptops normally have none; if one is present we do not run.
 */
const MANAGED_CONFIG = [
  "/etc/codex/config.toml",
  "/etc/codex/managed_config.toml",
  "/etc/codex/requirements.toml",
];

function hasManagedConfig({ platform = process.platform, env = process.env } = {}) {
  if (platform === "win32") {
    const programData = env.ProgramData ?? env.PROGRAMDATA ?? "C:\\ProgramData";
    return ["config.toml", "managed_config.toml", "requirements.toml"].some((name) =>
      existsSync(join(programData, "OpenAI", "Codex", name)),
    );
  }
  if (platform === "darwin" && existsSync("/Library/Managed Preferences/com.openai.codex.plist")) {
    return true;
  }
  return MANAGED_CONFIG.some((path) => existsSync(path));
}

/**
 * Exec flags for a plain question-and-answer call. The answer is Codex's final
 * message on stdout (progress goes to stderr), so no output file is needed.
 * `-c` values are bare TOML-or-string words so cmd.exe quoting cannot break them.
 */
function execArgs({ effort, known }) {
  const disabled = OFF_FEATURES.filter((name) => known.has(name));
  return [
    "exec",
    "--skip-git-repo-check",
    "--ephemeral",
    "--ignore-user-config",
    "--sandbox",
    "read-only",
    "--color",
    "never",
    ...disabled.flatMap((name) => ["--disable", name]),
    "-c",
    "web_search=disabled",
    // No MCP servers, even ones a system config would add.
    "-c",
    "mcp_servers={}",
    "-c",
    `model_reasoning_effort=${effort}`,
    "-",
  ];
}

/**
 * @returns {Promise<{installed: false} | {installed: true, loggedIn: boolean, authMethod: string}>}
 */
async function getStatus(options = {}) {
  const bin = options.bin ?? (await findCodex(options));
  if (!bin) return { installed: false };
  const { code, stdout, stderr } = await runSmall(bin, ["login", "status"], STATUS_TIMEOUT_MS);
  const text = `${stdout}\n${stderr}`;
  // "Logged in using ChatGPT", "Logged in using an API key", "API key configured"…
  const loggedIn = code === 0 && !/not logged in|logged out/i.test(text);
  let authMethod = "none";
  if (loggedIn)
    authMethod = /chatgpt/i.test(text) ? "chatgpt" : /api key/i.test(text) ? "api_key" : "other";
  return { installed: true, loggedIn, authMethod };
}

let loginChild = null;
const RESERVED = Symbol("reserved");

/** Starts OpenAI's own browser sign-in. The student finishes it in their browser. */
async function startLogin(options = {}) {
  if (loginChild) return { started: false };
  loginChild = RESERVED;
  let bin;
  try {
    bin = options.bin ?? (await findCodex(options));
  } finally {
    if (!bin) loginChild = null;
  }
  if (!bin) throw new RunnerError("not_installed", "Codex가 설치되어 있지 않아요.");
  const child = spawnCodex(bin, ["login"], { cwd: homedir(), timeoutMs: LOGIN_TIMEOUT_MS });
  const spawned = await new Promise((resolve) => {
    child.once("spawn", () => resolve(true));
    child.once("error", () => resolve(false));
  });
  if (!spawned) {
    loginChild = null;
    throw new RunnerError("run_failed", "Codex 로그인을 시작하지 못했어요. 다시 시도해 주세요.");
  }
  // Leave stdin open so the CLI keeps waiting while the browser is open.
  child.stdout.resume();
  child.stderr.resume();
  loginChild = child;
  const clear = () => {
    if (loginChild === child) loginChild = null;
  };
  child.on("close", clear);
  child.on("error", clear);
  return { started: true };
}

function stopLogin() {
  if (loginChild && loginChild !== RESERVED) killTree(loginChild);
  loginChild = null;
}

/**
 * Codex echoes the prompt (student material) to stderr, so classify only its own
 * error lines, never the whole log.
 */
function errorLines(stderr) {
  const lines = stderr.split(/\r?\n/).filter((line) => /^\s*(error|fatal)\b/i.test(line));
  return lines.length > 0 ? lines.join("\n") : stderr.slice(-400);
}

function classifyFailure(text) {
  if (/not logged in|codex login|sign in|unauthori[sz]ed|401|token (has )?expired/i.test(text)) {
    return new RunnerError("login_required", "ChatGPT에 로그인한 뒤 다시 시도해 주세요.");
  }
  if (/usage limit|rate limit|limit reached|quota|429/i.test(text)) {
    return new RunnerError(
      "limit_reached",
      "내 ChatGPT 요금제 사용량을 다 썼어요. 한도가 풀리면 다시 시도해 주세요.",
    );
  }
  return new RunnerError("run_failed", "GPT가 답을 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
}

/** The one path every Codex run takes. */
async function execute(prompt, { effort, timeoutMs, keepTail }, options) {
  const bin = options.bin ?? (await findCodex(options));
  if (!bin) throw new RunnerError("not_installed", "Codex가 설치되어 있지 않아요.");
  if (options.signal?.aborted) throw new RunnerError("cancelled", "취소했어요.");

  const { missing, known } = await probe(bin);
  if (missing.length > 0 || MUST_DISABLE.some((name) => !known.has(name))) {
    throw new RunnerError(
      "update_required",
      "Codex가 오래된 버전이에요. 터미널에서 Codex를 최신 버전으로 업데이트한 뒤 다시 시도해 주세요.",
    );
  }
  if (options.signal?.aborted) throw new RunnerError("cancelled", "취소했어요.");
  if ((options.hasManagedConfig ?? hasManagedConfig)()) {
    throw new RunnerError(
      "managed_config",
      "이 PC의 Codex에 회사·학교 관리 설정이 있어서 안전하게 실행할 수 없어요. 다른 AI를 골라 주세요.",
    );
  }

  // An empty folder, so Codex finds no project files or AGENTS.md.
  const cwd = await mkdtemp(join(tmpdir(), "arch-campus-ai-"));
  const started = Date.now();
  try {
    const child = spawnCodex(bin, execArgs({ effort, known }), {
      cwd,
      timeoutMs,
    });
    // Codex prints its progress to stderr and only the final answer to stdout.
    const collected = collectBoth(child, MAX_ANSWER_BYTES, timeoutMs + 10_000, { keepTail });
    if (options.signal?.aborted) killTree(child);
    else options.signal?.addEventListener("abort", () => killTree(child), { once: true });
    child.stdin.end(prompt);

    const { code, stdout, stderr, truncated } = await collected;
    if (options.signal?.aborted) throw new RunnerError("cancelled", "취소했어요.");
    if (truncated)
      throw new RunnerError("too_large", "답이 너무 길어요. 자료를 나눠서 다시 시도해 주세요.");
    if (Date.now() - started >= timeoutMs) {
      throw new RunnerError(
        "timeout",
        "GPT가 너무 오래 걸려서 멈췄어요. 자료를 줄여서 다시 시도해 주세요.",
      );
    }
    if (code !== 0) throw classifyFailure(errorLines(stderr));

    const text = stdout.trim();
    if (!text) {
      throw new RunnerError(
        "run_failed",
        "Codex가 응답하지 않았어요. 시간이 너무 오래 걸렸거나 실행이 중단됐어요.",
      );
    }
    return { text, durationMs: Date.now() - started };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

/**
 * @param {{task: string, material: string, question?: string}} input
 * @returns {Promise<{text: string, durationMs: number|null}>}
 */
async function runStudyTask(input, options = {}) {
  const prompt = checkedInput(() => buildStudyPrompt(input));
  const timeoutMs = options.timeoutMs ?? RUN_TIMEOUT_MS;
  return execute(prompt, { effort: effortForTask(input.task), timeoutMs }, options);
}

/**
 * Runs a complete prompt built by the arch-campus web app. `codex exec` takes no
 * system prompt, so `json` changes nothing here: the prompt itself asks for JSON.
 * @param {{prompt: string, tier?: "light"|"standard", json?: boolean}} input
 * @returns {Promise<{text: string, durationMs: number|null}>}
 */
async function runPrompt(input, options = {}) {
  const { prompt, tier } = checkedInput(() => checkPromptInput(input));
  const timeoutMs = options.timeoutMs ?? PROMPT_TIMEOUT_MS;
  return execute(prompt, { effort: TIER_EFFORT[tier], timeoutMs, keepTail: true }, options);
}

module.exports = {
  candidatePaths,
  findCodex,
  getStatus,
  startLogin,
  stopLogin,
  runStudyTask,
  runPrompt,
  execArgs,
  effortForTask,
  hasManagedConfig,
  classifyFailure,
  errorLines,
  OFF_FEATURES,
  TASK_EFFORT,
  _resetProbes: () => probes.clear(),
};
