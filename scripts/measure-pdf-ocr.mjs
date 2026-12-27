// Opt-in, billed: reads local PDFs with the server OCR path and one OCR model, to
// compare models on cost and quality before changing the default.
// Usage:
//   node --import tsx --env-file=.env.local scripts/measure-pdf-ocr.mjs \
//     --model claude-haiku-5-5 --out /tmp/ocr-haiku a.pdf b.pdf
// Writes <out>/<name>.final.txt (what the app stores) and <name>.raw.txt (model
// output only), and prints one JSON line per file. Never prints document text.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { model: { type: "string" }, out: { type: "string" } },
});
if (!values.model || !values.out || positionals.length === 0) {
  process.stderr.write("usage: --model <model id> --out <dir> <file.pdf>...\n");
  process.exit(2);
}
// The route reads this per call, so it must be set before any OCR runs.
process.env.PDF_OCR_MODEL_ID = values.model;

const { parsePdf } = await import("../src/lib/parsers/pdf.ts");
const { estimateCost } = await import("../src/lib/claude.ts");
const KRW_PER_USD = 1450;

await mkdir(values.out, { recursive: true });
for (const file of positionals) {
  const name = path.basename(file, path.extname(file));
  const calls = [];
  const started = performance.now();
  let parsed;
  let error;
  try {
    parsed = await parsePdf({
      bytes: new Uint8Array(await readFile(file)),
      filename: path.basename(file),
      mimeType: "application/pdf",
      onUsage: async (result) => {
        calls.push(result);
      },
    });
  } catch (e) {
    error = e instanceof Error ? e.name : "error";
  }
  const ms = Math.round(performance.now() - started);
  const sum = (key) => calls.reduce((total, call) => total + (call.usage[key] ?? 0), 0);
  const usd = calls.reduce((total, call) => total + estimateCost(call.usage, call.modelId), 0);
  if (parsed) {
    await writeFile(path.join(values.out, `${name}.final.txt`), parsed.text);
    await writeFile(
      path.join(values.out, `${name}.raw.txt`),
      calls.map((call) => call.text).join("\n\n"),
    );
  }
  process.stdout.write(
    `${JSON.stringify({
      file: path.basename(file),
      requestedModel: values.model,
      modelsUsed: [...new Set(calls.map((call) => call.modelId))],
      calls: calls.length,
      pages: parsed?.pageCount ?? null,
      inputTokens: sum("inputTokens"),
      cacheReadTokens: sum("cacheReadTokens"),
      cacheCreationTokens: sum("cacheCreationTokens"),
      outputTokens: sum("outputTokens"),
      usd: Number(usd.toFixed(5)),
      krw: Number((usd * KRW_PER_USD).toFixed(1)),
      krwPerPage: parsed?.pageCount
        ? Number(((usd * KRW_PER_USD) / parsed.pageCount).toFixed(2))
        : null,
      ms,
      warnings: parsed?.warnings ?? [],
      error: error ?? null,
    })}\n`,
  );
}
