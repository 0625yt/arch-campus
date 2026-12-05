import { access, readdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const files = ["README.md", "AGENTS.md", "CLAUDE.md", "services/hwp-converter/README.md"];
for (const root of ["docs", "src/prompts", ".claude/agents"]) {
  for (const entry of await readdir(root, { recursive: true })) {
    if (entry.endsWith(".md")) files.push(`${root}/${entry}`);
  }
}
let count = 0,
  failures = 0;
for (const file of files) {
  const source = (await readFile(file, "utf8"))
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`[^`\n]*`/g, "");
  for (const match of source.matchAll(/\]\(([^)]+)\)/g)) {
    const target = match[1].split("#")[0];
    // Absolute application routes in prompt examples are not filesystem links.
    if (!target || target.startsWith("/") || /^[a-z]+:/i.test(target)) continue;
    count++;
    try {
      await access(resolve(dirname(file), target));
    } catch {
      failures++;
      process.stderr.write(`Broken link: ${file} → ${target}\n`);
    }
  }
}
process.stdout.write(
  `${count} documentation links checked across ${files.length} files; ${failures} broken\n`,
);
process.exitCode = failures ? 1 : 0;
