// Prepares a study folder the student opens in their own Google Antigravity.
// The folder carries a workspace-only MCP config (.agents/mcp_config.json), so
// the student's global Antigravity settings are never touched.

const { lstat, mkdir, readFile, rename, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const { MAX_MATERIAL_CHARS } = require("./prompts.cjs");
const { RunnerError } = require("./claude-runner.cjs");

const README = `# arch-campus 공부 폴더

이 폴더를 Google Antigravity에서 열면, Antigravity가 arch-campus 공부 도구를 쓸 수 있어요.
사용량은 내 Google AI 구독에서 차감되고, arch-campus는 Antigravity의 로그인 정보를 보지 않아요.

1. 터미널에서 이 폴더로 이동한 뒤 \`agy\`를 실행하거나, Antigravity 앱에서 이 폴더를 열어요.
2. 이렇게 말해 보세요.
   - "arch-campus 자료 목록 보여 줘"
   - "광합성 자료로 복습 요약 만들어서 저장해 줘"
   - "이 자료로 복습 문제 5개 만들어 줘"
3. 만든 요약·문제는 notes 폴더에 저장돼요.

materials 폴더에는 arch-campus 앱에서 보낸 자료가 들어 있어요. 직접 .md나 .txt 파일을 넣어도 돼요.
도구를 처음 쓸 때 Antigravity가 허락을 물으면 허용해 주세요.
`;

function safeTitle(title) {
  const clean = String(title ?? "")
    .replace(/[\\/:*?"<>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 60);
  return clean || "자료";
}

/**
 * @param {{root: string, title?: string, material?: string, execPath: string, serverPath: string}} options
 * @returns {Promise<{dir: string, materialFile: string | null}>}
 */
async function prepareStudyWorkspace({ root, title, material, execPath, serverPath }) {
  const text = typeof material === "string" ? material.trim() : "";
  if (text.length > MAX_MATERIAL_CHARS) {
    throw new RunnerError("material_too_long", "자료가 너무 길어요. 나눠서 넣어 주세요.");
  }
  for (const name of [".agents", "materials", "notes"]) {
    await mkdir(join(root, name), { recursive: true, mode: 0o700 });
    const info = await lstat(join(root, name));
    // A link or junction here would send our writes somewhere else.
    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new RunnerError(
        "bad_folder",
        "공부 폴더 구조가 바뀌었어요. 폴더 이름을 바꾸고 다시 시도해 주세요.",
      );
    }
  }

  // Our server entry is rewritten each time (the app's path changes with updates);
  // servers the student added themselves are kept.
  const configFile = join(root, ".agents", "mcp_config.json");
  let config = {};
  try {
    const parsed = JSON.parse(await readFile(configFile, "utf8"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) config = parsed;
  } catch {
    // Missing or unreadable: start fresh.
  }
  const servers =
    config.mcpServers && typeof config.mcpServers === "object" ? { ...config.mcpServers } : {};
  servers["arch-campus"] = {
    command: execPath,
    args: [serverPath],
    env: { ELECTRON_RUN_AS_NODE: "1", ARCH_STUDY_DIR: root },
    timeoutSeconds: 60,
  };
  // Write a new file and rename it over the old one: a link at this name is replaced, not followed.
  const temp = `${configFile}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(temp, `${JSON.stringify({ ...config, mcpServers: servers }, null, 2)}\n`, {
    flag: "wx",
    mode: 0o600,
  });
  await rename(temp, configFile);

  const readme = join(root, "README.md");
  const existing = await readFile(readme, "utf8").catch(() => null);
  if (existing === null) await writeFile(readme, README, { flag: "wx" }).catch(() => {});

  let materialFile = null;
  if (text) {
    const base = safeTitle(title);
    for (let n = 1; n < 100; n++) {
      const name = n === 1 ? `${base}.md` : `${base} (${n}).md`;
      try {
        await writeFile(join(root, "materials", name), `${text}\n`, { flag: "wx", mode: 0o600 });
        materialFile = name;
        break;
      } catch (error) {
        if (error?.code !== "EEXIST") throw error;
      }
    }
  }
  return { dir: root, materialFile };
}

module.exports = { prepareStudyWorkspace, safeTitle, README };
