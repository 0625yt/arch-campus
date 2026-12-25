import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { JOB_TOOLS } from "./job-tools";

it("only uses job tools that the latest database constraint allows", () => {
  const dir = join(process.cwd(), "supabase/migrations");
  const definitions = readdirSync(dir)
    .sort()
    .flatMap((file) => [
      ...readFileSync(join(dir, file), "utf8").matchAll(
        /add constraint jobs_tool_check check \(tool in \(([^)]*)\)/g,
      ),
    ]);
  const allowed = [...(definitions.at(-1)?.[1] ?? "").matchAll(/'([^']+)'/g)].map(
    ([, tool]) => tool,
  );
  expect(allowed.length).toBeGreaterThan(0);
  expect(JOB_TOOLS.filter((tool) => !allowed.includes(tool))).toEqual([]);
});
