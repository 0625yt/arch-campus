// PreToolUse guard: blocks edits that AGENTS.md §6 says need the user's confirmation.
// - committed migrations in supabase/migrations (create a new migration instead)
// - .env files (secrets)
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename, relative } from "node:path";

const input = JSON.parse(readFileSync(0, "utf8"));
const filePath = input.tool_input?.file_path;
if (!filePath) process.exit(0);

const root = input.cwd ?? process.cwd();
const rel = relative(root, filePath).replaceAll("\\", "/");

function block(reason) {
  process.stderr.write(`${reason}\n`);
  process.exit(2);
}

if (/^\.env(\..*)?$/.test(basename(rel))) {
  block(".env 파일은 직접 수정하지 않는다. 필요한 키 이름만 사용자에게 알려준다.");
}

if (rel.startsWith("supabase/migrations/") && rel.endsWith(".sql")) {
  try {
    execFileSync("git", ["ls-files", "--error-unmatch", rel], { cwd: root, stdio: "ignore" });
    block(
      `${rel}은 이미 커밋된 마이그레이션이다. 수정하지 말고 다음 번호로 새 마이그레이션을 만든다. 꼭 고쳐야 하면 사용자에게 먼저 묻는다.`,
    );
  } catch {
    // untracked new migration: allowed
  }
}
