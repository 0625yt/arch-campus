const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync, readFileSync, readdirSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { prepareStudyWorkspace } = require("../src/study-workspace.cjs");
const { handleMessage, safeName } = require("../src/study-mcp-server.cjs");

const SERVER = join(__dirname, "..", "src", "study-mcp-server.cjs");

async function workspace(material = "캘빈 회로는 스트로마에서 일어난다.") {
  const root = mkdtempSync(join(tmpdir(), "study-ws-"));
  const result = await prepareStudyWorkspace({
    root,
    title: "3주차/광합성",
    material,
    execPath: process.execPath,
    serverPath: SERVER,
  });
  return { root, ...result };
}

test("workspace: writes a workspace-only MCP config, the material and a README", async () => {
  const { root, materialFile } = await workspace();
  assert.equal(materialFile, "3주차 광합성.md");
  const config = JSON.parse(readFileSync(join(root, ".agents", "mcp_config.json"), "utf8"));
  const server = config.mcpServers["arch-campus"];
  assert.equal(server.command, process.execPath);
  assert.deepEqual(server.args, [SERVER]);
  assert.equal(server.env.ELECTRON_RUN_AS_NODE, "1");
  assert.equal(server.env.ARCH_STUDY_DIR, root);
  assert.ok(readFileSync(join(root, "README.md"), "utf8").includes("Antigravity"));

  // A second material with the same title never overwrites the first.
  const again = await prepareStudyWorkspace({
    root,
    title: "3주차/광합성",
    material: "두 번째",
    execPath: process.execPath,
    serverPath: SERVER,
  });
  assert.equal(again.materialFile, "3주차 광합성 (2).md");
});

test("mcp: speaks JSON-RPC over stdio and lists, reads and saves", async () => {
  const { root } = await workspace();
  const child = spawn(process.execPath, [SERVER], {
    env: { ...process.env, ARCH_STUDY_DIR: root },
    stdio: ["pipe", "pipe", "inherit"],
  });
  const replies = new Map();
  let buffer = "";
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    for (let i = buffer.indexOf("\n"); i !== -1; i = buffer.indexOf("\n")) {
      const message = JSON.parse(buffer.slice(0, i));
      buffer = buffer.slice(i + 1);
      replies.get(message.id)?.(message);
    }
  });
  let id = 0;
  const call = (method, params) =>
    new Promise((resolve) => {
      const n = ++id;
      replies.set(n, resolve);
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: n, method, params })}\n`);
    });
  try {
    const init = await call("initialize", { protocolVersion: "2025-06-18", capabilities: {} });
    assert.equal(init.result.serverInfo.name, "arch-campus-study");
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`,
    );

    const tools = await call("tools/list", {});
    assert.deepEqual(
      tools.result.tools.map((tool) => tool.name),
      ["list_materials", "read_material", "get_study_guide", "save_study_note"],
    );

    const list = await call("tools/call", { name: "list_materials", arguments: {} });
    assert.match(list.result.content[0].text, /3주차 광합성\.md/);

    const read = await call("tools/call", {
      name: "read_material",
      arguments: { name: "3주차 광합성.md" },
    });
    assert.match(read.result.content[0].text, /스트로마/);

    const saved = await call("tools/call", {
      name: "save_study_note",
      arguments: { title: "광합성 요약", kind: "summary", content: "캘빈 회로: 스트로마" },
    });
    assert.equal(saved.result.isError, undefined);
    const notes = readdirSync(join(root, "notes"));
    assert.equal(notes.length, 1);
    const note = readFileSync(join(root, "notes", notes[0]), "utf8");
    assert.match(note, /캘빈 회로: 스트로마/);
    assert.match(note, /AI가 만든 복습 노트/);
  } finally {
    child.kill();
  }
});

test("mcp: tools cannot leave the study folder", async () => {
  const { root } = await workspace();
  writeFileSync(join(root, "secret.txt"), "비밀");
  const env = { ARCH_STUDY_DIR: root };
  for (const name of ["../secret.txt", "/etc/passwd", "..", ".hidden.md", "a/b.md", "C:\\x.md"]) {
    const reply = await handleMessage(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "read_material", arguments: { name } },
      },
      env,
    );
    assert.equal(reply.result.isError, true, name);
    assert.doesNotMatch(reply.result.content[0].text, /비밀/);
  }
  assert.throws(() => safeName("x\u0001.md"));

  const bad = await handleMessage(
    {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "save_study_note",
        arguments: { title: "../../x", kind: "summary", content: "a" },
      },
    },
    env,
  );
  assert.equal(bad.result.isError, undefined);
  assert.equal(readdirSync(join(root, "notes")).length, 1);
  assert.ok(!readdirSync(root).some((name) => name.endsWith("x.md")));
});

test("mcp: study guide carries the arch-campus rules", async () => {
  const reply = await handleMessage(
    {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "get_study_guide", arguments: { task: "quiz" } },
    },
    { ARCH_STUDY_DIR: tmpdir() },
  );
  assert.match(reply.result.content[0].text, /대신 써 주지 않아요/);
  assert.match(reply.result.content[0].text, /정답과 해설/);
});

test("mcp: links inside the study folder are refused, never followed", async () => {
  const { symlinkSync, mkdirSync } = require("node:fs");
  const { root } = await workspace();
  const outside = mkdtempSync(join(tmpdir(), "outside-"));
  writeFileSync(join(outside, "secret.md"), "비밀");
  symlinkSync(join(outside, "secret.md"), join(root, "materials", "link.md"));
  const env = { ARCH_STUDY_DIR: root };
  const read = await handleMessage(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "read_material", arguments: { name: "link.md" } },
    },
    env,
  );
  assert.equal(read.result.isError, true);
  assert.doesNotMatch(read.result.content[0].text, /비밀/);

  // notes/ swapped for a link to another folder: saving is refused.
  const { rmSync } = require("node:fs");
  rmSync(join(root, "notes"), { recursive: true });
  mkdirSync(join(outside, "notes"));
  symlinkSync(join(outside, "notes"), join(root, "notes"));
  const save = await handleMessage(
    {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "save_study_note", arguments: { title: "x", kind: "notes", content: "y" } },
    },
    env,
  );
  assert.equal(save.result.isError, true);
  assert.equal(readdirSync(join(outside, "notes")).length, 0);
});

test("workspace: keeps the student's own MCP servers and never writes through a config link", async () => {
  const { root } = await workspace();
  const configFile = join(root, ".agents", "mcp_config.json");
  writeFileSync(configFile, JSON.stringify({ mcpServers: { mine: { command: "x" } } }));
  await prepareStudyWorkspace({ root, execPath: process.execPath, serverPath: SERVER });
  const config = JSON.parse(readFileSync(configFile, "utf8"));
  assert.ok(config.mcpServers.mine);
  assert.ok(config.mcpServers["arch-campus"]);

  const { symlinkSync, rmSync } = require("node:fs");
  const target = join(mkdtempSync(join(tmpdir(), "target-")), "victim.json");
  writeFileSync(target, "keep");
  rmSync(configFile);
  symlinkSync(target, configFile);
  await prepareStudyWorkspace({ root, execPath: process.execPath, serverPath: SERVER });
  assert.equal(readFileSync(target, "utf8"), "keep");
});
