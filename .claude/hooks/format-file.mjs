// PostToolUse: formats the edited file with the project's Biome config.
// Skips silently when dependencies are not installed or the file type is not formatted.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const input = JSON.parse(readFileSync(0, "utf8"));
const filePath = input.tool_input?.file_path;
const root = input.cwd ?? process.cwd();
const biome = join(root, "node_modules", ".bin", "biome");

if (!filePath || !/\.(c|m)?(j|t)sx?$|\.json$|\.css$/.test(filePath) || !existsSync(biome)) {
  process.exit(0);
}

try {
  execFileSync(biome, ["format", "--write", "--no-errors-on-unmatched", filePath], {
    cwd: root,
    stdio: "ignore",
  });
} catch {
  // formatting problems are reported by `npm run check`; never block the edit
}
