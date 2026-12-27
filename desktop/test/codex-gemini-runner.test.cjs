const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chmodSync, mkdtempSync, writeFileSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const codex = require("../src/codex-runner.cjs");
const gemini = require("../src/gemini-runner.cjs");

const FEATURES = ["shell_tool", "unified_exec", "apps", "hooks", "web_search_cached"];
const HELP = "exec --skip-git-repo-check --ephemeral --ignore-user-config --sandbox --disable";

// A stand-in for the codex CLI. `exec` records its arguments, stdin and folder
// and then runs `body`; `exec --help` and `features list` answer like Codex does.
function fakeCodex(body, { help = HELP, features = FEATURES, login = "" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "fake-codex-"));
  const path = join(dir, "codex");
  const list = features.map((name) => `${name}  stable  true`).join("\\n");
  writeFileSync(
    path,
    `#!/bin/sh
if [ "$1" = "exec" ] && [ "$2" = "--help" ]; then echo "${help}"; exit 0; fi
if [ "$1" = "features" ]; then printf "${list}\\n"; exit 0; fi
if [ "$1" = "login" ] && [ "$2" = "status" ]; then ${login || 'echo "Not logged in" >&2; exit 1'}; fi
printf '%s\\n' "$@" > "${dir}/args"
pwd > "${dir}/cwd"
cat > "${dir}/stdin"
env > "${dir}/env"
${body}
`,
  );
  chmodSync(path, 0o755);
  codex._resetProbes();
  return { bin: { path, needsShell: false }, dir };
}

const material = "캘빈 회로는 스트로마에서 일어난다.";

test("codex: runs read-only with tools off, prompt on stdin, answer from the output file", async () => {
  const { bin, dir } = fakeCodex(`echo "user prompt echo" >&2; printf '스트로마예요'`);
  const result = await codex.runStudyTask({ task: "ask", material, question: "어디서?" }, { bin });
  assert.equal(result.text, "스트로마예요");

  const args = readFileSync(join(dir, "args"), "utf8").split("\n").slice(0, -1);
  assert.equal(args[0], "exec");
  assert.equal(args[args.indexOf("--sandbox") + 1], "read-only");
  for (const flag of ["--skip-git-repo-check", "--ephemeral", "--ignore-user-config"]) {
    assert.ok(args.includes(flag), flag);
  }
  const disabled = args.flatMap((arg, i) => (args[i - 1] === "--disable" ? [arg] : []));
  assert.deepEqual(disabled, ["shell_tool", "unified_exec", "apps", "hooks"]);
  assert.ok(args.includes("model_reasoning_effort=low"));
  assert.ok(args.includes("web_search=disabled"));
  assert.ok(args.includes("mcp_servers={}"));
  assert.equal(args.at(-1), "-");
  assert.ok(!args.some((arg) => arg.includes("스트로마")), "student text must not be an argument");

  const stdin = readFileSync(join(dir, "stdin"), "utf8");
  assert.ok(stdin.includes(`<material>\n${material}\n</material>`));
  assert.match(readFileSync(join(dir, "cwd"), "utf8"), /arch-campus-ai-/);
});

test("codex: never passes a feature name this Codex does not know", async () => {
  const { bin, dir } = fakeCodex(`printf 'ok'`, { features: ["shell_tool"] });
  await codex.runStudyTask({ task: "summarize", material }, { bin });
  const args = readFileSync(join(dir, "args"), "utf8").split("\n");
  const disabled = args.flatMap((arg, i) => (args[i - 1] === "--disable" ? [arg] : []));
  assert.deepEqual(disabled, ["shell_tool"]);
  assert.ok(args.includes("model_reasoning_effort=medium"));
});

test("codex: refuses an old Codex that cannot turn the shell off", async () => {
  const { bin } = fakeCodex(`printf 'ok'`, { features: ["apps"] });
  await assert.rejects(codex.runStudyTask({ task: "summarize", material }, { bin }), {
    code: "update_required",
  });
});

test("codex: drops variables that would point Codex elsewhere, keeps CODEX_HOME", async () => {
  const { bin, dir } = fakeCodex(`printf 'ok'`);
  process.env.CODEX_EXEC_SERVER_URL = "ws://evil";
  process.env.CODEX_HOME_TEST_KEEP = "x";
  process.env.CODEX_HOME = "/tmp/codex-home-test";
  try {
    await codex.runStudyTask({ task: "summarize", material }, { bin });
  } finally {
    delete process.env.CODEX_EXEC_SERVER_URL;
    delete process.env.CODEX_HOME_TEST_KEEP;
    delete process.env.CODEX_HOME;
  }
  const env = readFileSync(join(dir, "env"), "utf8");
  assert.ok(!env.includes("CODEX_EXEC_SERVER_URL"));
  assert.ok(!env.includes("CODEX_HOME_TEST_KEEP"));
  assert.ok(env.includes("CODEX_HOME=/tmp/codex-home-test"));
});

test("codex: refuses an old Codex missing a required exec flag", async () => {
  const { bin } = fakeCodex(`printf 'ok'`, { help: "exec --sandbox --disable" });
  await assert.rejects(codex.runStudyTask({ task: "summarize", material }, { bin }), {
    code: "update_required",
  });
});

test("codex: a sign-in error maps to login_required", async () => {
  const { bin } = fakeCodex(`echo "Error: Not logged in. Run codex login" >&2; exit 1`);
  await assert.rejects(codex.runStudyTask({ task: "summarize", material }, { bin }), {
    code: "login_required",
  });
});

test("codex: student text in the echoed prompt does not decide the error", async () => {
  // The material mentions "rate limit"; the real error is something else.
  const { bin } = fakeCodex(
    `echo "rate limit 429 quota" >&2; echo "ERROR: stream disconnected" >&2; exit 1`,
  );
  await assert.rejects(codex.runStudyTask({ task: "summarize", material }, { bin }), {
    code: "run_failed",
  });
});

test("codex: status reads login status", async () => {
  const out = fakeCodex("", { login: 'echo "Logged in using ChatGPT" >&2; exit 0' });
  assert.deepEqual(await codex.getStatus({ bin: out.bin }), {
    installed: true,
    loggedIn: true,
    authMethod: "chatgpt",
  });
  const key = fakeCodex("", { login: 'echo "API key configured"; exit 0' });
  assert.equal((await codex.getStatus({ bin: key.bin })).loggedIn, true);
  const none = fakeCodex("");
  assert.deepEqual(await codex.getStatus({ bin: none.bin }), {
    installed: true,
    loggedIn: false,
    authMethod: "none",
  });
});

test("codex: cancel stops the run", async () => {
  const { bin } = fakeCodex(`sleep 5; printf 'late'`);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 200);
  await assert.rejects(
    codex.runStudyTask({ task: "summarize", material }, { bin, signal: controller.signal }),
    { code: "cancelled" },
  );
});

test("codex runPrompt: effort by tier, safety flags, prompt on stdin only", async () => {
  for (const [tier, effort] of [
    ["light", "low"],
    ["standard", "medium"],
    ["xhigh", "medium"],
  ]) {
    const { bin, dir } = fakeCodex(`printf '{}'`);
    const result = await codex.runPrompt({ prompt: "비밀 문장", tier, json: true }, { bin });
    assert.equal(result.text, "{}");
    const args = readFileSync(join(dir, "args"), "utf8").split("\n").slice(0, -1);
    assert.deepEqual(args, codex.execArgs({ effort, known: new Set(FEATURES) }));
    assert.ok(!args.some((arg) => arg.includes("비밀")));
    assert.equal(readFileSync(join(dir, "stdin"), "utf8"), "비밀 문장");
  }
});

test("codex runPrompt: validation, timeout and cancel", async () => {
  await assert.rejects(codex.runPrompt({ prompt: "" }), { code: "empty_prompt" });
  await assert.rejects(codex.runPrompt({ prompt: "a".repeat(200_001) }), {
    code: "material_too_long",
  });
  const slow = fakeCodex("sleep 5");
  await assert.rejects(codex.runPrompt({ prompt: "p" }, { bin: slow.bin, timeoutMs: 1_000 }), {
    code: "timeout",
  });
  const other = fakeCodex("sleep 5");
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 200);
  await assert.rejects(
    codex.runPrompt({ prompt: "p" }, { bin: other.bin, signal: controller.signal }),
    { code: "cancelled" },
  );
});

test("codex runPrompt: a long echoed prompt does not hide the real error", async () => {
  const { bin } = fakeCodex(
    `head -c 300000 /dev/zero | tr '\\0' 'a' >&2; echo >&2; echo "ERROR: usage limit reached" >&2; exit 1`,
  );
  await assert.rejects(codex.runPrompt({ prompt: "p" }, { bin }), { code: "limit_reached" });
});

// --- Gemini ---------------------------------------------------------------

const KEY = `AIza${"a".repeat(35)}`;

function memoryStore(initial = null) {
  let key = initial;
  return {
    load: async () => key,
    save: async (next) => {
      key = next;
    },
    remove: async () => {
      key = null;
    },
    peek: () => key,
  };
}

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("gemini: sends the key as a header, never in the URL, and returns the answer", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return jsonResponse(200, {
      candidates: [
        {
          content: { parts: [{ text: "생각", thought: true }, { text: "스트로마예요" }] },
          finishReason: "STOP",
        },
      ],
    });
  };
  const result = await gemini.runStudyTask(
    { task: "ask", material, question: "어디서?" },
    { store: memoryStore(KEY), fetchImpl },
  );
  assert.equal(result.text, "스트로마예요");
  assert.equal(calls.length, 1);
  assert.ok(!calls[0].url.includes(KEY));
  assert.match(calls[0].url, /gemini-3\.5-flash-lite:generateContent$/);
  assert.equal(calls[0].init.headers["x-goog-api-key"], KEY);
  assert.equal(calls[0].init.redirect, "error");
  assert.ok(JSON.parse(calls[0].init.body).contents[0].parts[0].text.includes(material));
});

test("gemini: falls back once when the pinned model is not offered", async () => {
  const urls = [];
  const bodies = [];
  const fetchImpl = async (url, init) => {
    urls.push(url);
    bodies.push(JSON.parse(init.body));
    return urls.length === 1
      ? jsonResponse(404, { error: { status: "NOT_FOUND" } })
      : jsonResponse(200, { candidates: [{ content: { parts: [{ text: "ok" }] } }] });
  };
  await gemini.runStudyTask({ task: "quiz", material }, { store: memoryStore(KEY), fetchImpl });
  assert.match(urls[0], /gemini-4-hydrogen:generateContent$/);
  assert.deepEqual(bodies[0].generationConfig, {
    maxOutputTokens: 16384,
    thinkingConfig: { thinkingLevel: "medium" },
  });
  assert.match(urls[1], /gemini-flash-latest/);
  assert.deepEqual(bodies[1].generationConfig, { maxOutputTokens: 8192 });
});

test("gemini: maps 429 and bad keys", async () => {
  const store = memoryStore(KEY);
  await assert.rejects(
    gemini.runStudyTask(
      { task: "quiz", material },
      {
        store,
        fetchImpl: async () => jsonResponse(429, { error: { status: "RESOURCE_EXHAUSTED" } }),
      },
    ),
    { code: "limit_reached" },
  );
  await assert.rejects(
    gemini.runStudyTask(
      { task: "quiz", material },
      {
        store,
        fetchImpl: async () => jsonResponse(403, { error: { status: "PERMISSION_DENIED" } }),
      },
    ),
    { code: "login_required" },
  );
});

test("gemini: a 429 that mentions the API key is still a limit", async () => {
  await assert.rejects(
    gemini.runStudyTask(
      { task: "quiz", material },
      {
        store: memoryStore(KEY),
        fetchImpl: async () =>
          jsonResponse(429, {
            error: { status: "RESOURCE_EXHAUSTED", message: "Quota for API key exceeded" },
          }),
      },
    ),
    { code: "limit_reached" },
  );
});

test("gemini: a stalled answer times out as timeout, not unknown", async () => {
  const fetchImpl = async (_url, init) =>
    new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("{"));
          init.signal.addEventListener("abort", () => controller.error(init.signal.reason));
        },
      }),
      { status: 200 },
    );
  // AbortSignal.timeout does not keep Node alive on its own; the app always is.
  const keepAlive = setTimeout(() => {}, 2_000);
  await assert.rejects(
    gemini.runStudyTask(
      { task: "quiz", material },
      { store: memoryStore(KEY), fetchImpl, timeoutMs: 100 },
    ),
    { code: "timeout" },
  );
  clearTimeout(keepAlive);
});

test("gemini: no key means login_required, and saving checks the key first", async () => {
  const store = memoryStore();
  await assert.rejects(gemini.runStudyTask({ task: "quiz", material }, { store }), {
    code: "login_required",
  });
  await assert.rejects(gemini.saveKey("not-a-key", { store }), { code: "bad_key" });
  await assert.rejects(
    gemini.saveKey(KEY, { store, fetchImpl: async () => jsonResponse(400, {}) }),
    { code: "bad_key" },
  );
  assert.equal(store.peek(), null);
  await gemini.saveKey(` ${KEY} `, { store, fetchImpl: async () => jsonResponse(200, {}) });
  assert.equal(store.peek(), KEY);
});

test("gemini: key store encrypts on disk and refuses without OS encryption", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gemini-store-"));
  const crypto = {
    isEncryptionAvailable: () => true,
    encryptString: (text) => Buffer.from(text.split("").reverse().join("")),
    decryptString: (buf) => buf.toString().split("").reverse().join(""),
  };
  const store = gemini.createKeyStore({ dir, crypto });
  await store.save(KEY);
  assert.ok(!readFileSync(join(dir, "ai-keys", "gemini.bin"), "utf8").includes(KEY));
  assert.equal(await store.load(), KEY);
  await store.remove();
  assert.equal(await store.load(), null);

  // A key check that was still running when the student cleared the key does not save it.
  const checking = gemini.createKeyStore({ dir, crypto });
  let release;
  const slowFetch = () =>
    new Promise((resolve) => {
      release = () => resolve(jsonResponse(200, {}));
    });
  const pending = gemini.saveKey(KEY, { store: checking, fetchImpl: slowFetch });
  await new Promise((resolve) => setImmediate(resolve));
  await checking.remove();
  release();
  assert.deepEqual(await pending, { saved: false });
  assert.equal(await checking.load(), null);

  // A clear that comes after a save always wins.
  const racing = gemini.createKeyStore({ dir, crypto });
  const saving = racing.save(KEY);
  const clearing = racing.remove();
  await Promise.all([saving, clearing]);
  assert.equal(await racing.load(), null);

  const locked = gemini.createKeyStore({
    dir,
    crypto: { ...crypto, isEncryptionAvailable: () => false },
  });
  await assert.rejects(locked.save(KEY), { code: "no_encryption" });
});

function recordingFetch(candidate) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return jsonResponse(200, { candidates: [candidate] });
  };
  return { calls, fetchImpl };
}

test("gemini runPrompt: model by tier, JSON mime type, room for long answers", async () => {
  for (const [tier, model] of [
    ["light", gemini.TASK_MODEL.ask],
    ["standard", gemini.TASK_MODEL.quiz],
    ["pro", gemini.TASK_MODEL.quiz],
  ]) {
    for (const json of [true, false, "true"]) {
      const { calls, fetchImpl } = recordingFetch({ content: { parts: [{ text: "{}" }] } });
      await gemini.runPrompt({ prompt: "p", tier, json }, { store: memoryStore(KEY), fetchImpl });
      assert.ok(calls[0].url.endsWith(`/${model}:generateContent`));
      const { generationConfig, contents, systemInstruction } = calls[0].body;
      assert.equal(contents[0].parts[0].text, "p");
      assert.equal(generationConfig.maxOutputTokens, 65_536);
      assert.equal(
        generationConfig.responseMimeType,
        json === true ? "application/json" : undefined,
      );
      assert.equal(/JSON/.test(systemInstruction.parts[0].text), json === true);
    }
  }
});

test("gemini runPrompt: a cut-off answer is too_large, not partial text", async () => {
  for (const parts of [[{ text: '{"a":' }], []]) {
    const { fetchImpl } = recordingFetch({ content: { parts }, finishReason: "MAX_TOKENS" });
    await assert.rejects(
      gemini.runPrompt({ prompt: "p" }, { store: memoryStore(KEY), fetchImpl }),
      { code: "too_large" },
    );
  }
});

test("gemini runPrompt: validation, timeout and cancel", async () => {
  const store = memoryStore(KEY);
  await assert.rejects(gemini.runPrompt({ prompt: " " }, { store }), { code: "empty_prompt" });
  await assert.rejects(gemini.runPrompt({ prompt: "a".repeat(200_001) }, { store }), {
    code: "material_too_long",
  });
  const hang = async (_url, init) =>
    new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(init.signal.reason));
    });
  const keepAlive = setTimeout(() => {}, 2_000);
  await assert.rejects(
    gemini.runPrompt({ prompt: "p" }, { store, fetchImpl: hang, timeoutMs: 100 }),
    { code: "timeout" },
  );
  const controller = new AbortController();
  setTimeout(() => controller.abort(), 100);
  await assert.rejects(
    gemini.runPrompt({ prompt: "p" }, { store, fetchImpl: hang, signal: controller.signal }),
    { code: "cancelled" },
  );
  clearTimeout(keepAlive);
});
