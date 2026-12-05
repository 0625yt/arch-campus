// Paid, opt-in browser → Storage → parser → summary/quiz regression on supplied PDFs.
// Owns one disposable account; never touches existing course data.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { createSourceLocator } from "../src/lib/source-grounding.ts";

assert.ok(
  process.env.RELEASE_FILES_MANIFEST ||
    (process.env.EXAM_FIXTURE_DIR && process.env.EXAM_ORIGINAL_DIR),
  "Provide the private parsed fixture and original PDF directories explicitly",
);
const base = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3015");
const out = process.env.RELEASE_OUTPUT_DIR ?? ".tmp/release-2026-10-19/real-files";
await mkdir(out, { recursive: true });
const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
);
let user, browser;
const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.info(`PASS ${name}`);
  } catch (e) {
    results.push({ name, ok: false, error: e.message });
    console.info(`FAIL ${name}: ${e.message}`);
  }
  await writeFile(`${out}/checks.json`, JSON.stringify(results, null, 2));
}
try {
  const email = `arch-real-files-${randomUUID()}@example.invalid`,
    password = randomBytes(24).toString("base64url");
  const made = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw made.error;
  user = made.data.user.id;
  const seeded = await db
    .from("profiles")
    .update({
      display_name: "실제 자료 업로드 검증",
      university: "검증 대학",
      department: "검증 학과",
      year: 1,
    })
    .eq("id", user);
  if (seeded.error) throw seeded.error;
  const created = await db
    .from("courses")
    .insert({ owner_id: user, name: "실제 첨부 PDF 검증", category: "personal" })
    .select("id")
    .single();
  if (created.error) throw created.error;
  const course = created.data.id;
  const docs = process.env.RELEASE_FILES_MANIFEST
    ? JSON.parse(await readFile(process.env.RELEASE_FILES_MANIFEST, "utf8"))
    : await Promise.all(
        Array.from({ length: 6 }, async (_, n) =>
          JSON.parse(
            await readFile(join(process.env.EXAM_FIXTURE_DIR, `parsed-${n + 1}.json`), "utf8"),
          ),
        ),
      );
  const files = docs.map((d) => d.path ?? join(process.env.EXAM_ORIGINAL_DIR, d.filename));
  const jar = new Map();
  const auth = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => [...jar.values()],
        setAll: (values) =>
          values.forEach((v) => {
            jar.set(v.name, v);
          }),
      },
    },
  );
  const signed = await auth.auth.signInWithPassword({ email, password });
  if (signed.error) throw signed.error;
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addCookies(
    [...jar.values()].map(({ name, value }) => ({
      name,
      value,
      domain: base.hostname,
      path: "/",
      secure: base.protocol === "https:",
      sameSite: "Lax",
    })),
  );
  const page = await context.newPage();
  const registrations = [];
  page.on("response", async (r) => {
    if (new URL(r.url()).pathname === "/api/materials/finalize") {
      const body = await r.json().catch(() => ({}));
      registrations.push({ status: r.status(), body });
    }
  });
  await page.goto(`${base.origin}/dashboard/study/${course}`);
  await page.waitForFunction(() => {
    const f = document.querySelector('#upload-zone input[type="file"]');
    return f && !f.disabled;
  });
  await page.locator('input[type="file"]').setInputFiles(files);
  await page
    .getByRole("button", {
      name: files.length === 1 ? "올리기" : `${files.length}개 올리기`,
      exact: true,
    })
    .click();
  await page.waitForFunction(
    () => document.querySelector("#upload-zone")?.getAttribute("aria-busy") !== "true",
    undefined,
    { timeout: 180000 },
  );
  await page.screenshot({ path: `${out}/batch-mobile.png`, fullPage: true });
  await check(
    `${files.length} real files upload through the mobile UI without a failed registration`,
    async () => {
      assert.equal(registrations.length, files.length);
      assert.ok(
        registrations.every((r) => r.status === 200 && r.body.ok),
        JSON.stringify(registrations.filter((r) => r.status !== 200)),
      );
    },
  );
  // Leave and reopen the course: generation must continue without the upload page.
  await page.goto(`${base.origin}/dashboard`);
  await page.goto(`${base.origin}/dashboard/study/${course}`);
  await check("leaving and reopening preserves every registered material", async () => {
    const rows = await db
      .from("materials")
      .select("id")
      .eq("owner_id", user)
      .eq("course_id", course);
    if (rows.error) throw rows.error;
    assert.equal(rows.data.length, files.length);
  });
  let jobs = [];
  for (let n = 0; n < 360; n++) {
    const r = await db
      .from("jobs")
      .select("id,material_id,tool,status,error_message,checkpoint_progress")
      .eq("owner_id", user);
    if (r.error) throw r.error;
    jobs = r.data;
    if (
      jobs.length === files.length &&
      jobs.every((j) => ["done", "error", "cancelled"].includes(j.status))
    )
      break;
    if (n % 12 === 0)
      console.info(
        `PROGRESS ${jobs.filter((j) => j.status === "done").length}/${files.length} summaries complete; ${jobs.filter((j) => j.status === "error").length} errors`,
      );
    await delay(2000);
  }
  await writeFile(`${out}/jobs.json`, JSON.stringify(jobs, null, 2));
  const mats = await db
    .from("materials")
    .select("id,title,original_filename,storage_path,full_text,page_count,summary_payload")
    .eq("owner_id", user)
    .eq("course_id", course);
  if (mats.error) throw mats.error;
  await writeFile(`${out}/materials.json`, JSON.stringify(mats.data, null, 2));
  for (const material of mats.data) {
    const name = material.original_filename.normalize("NFC");
    await check(`${name}: only the summary runs after upload and navigation`, async () => {
      const own = jobs.filter((j) => j.material_id === material.id);
      assert.deepEqual(
        own.map((job) => job.tool),
        ["summarize"],
      );
      assert.equal(own[0].status, "done", own[0].error_message);
    });
    await check(`${name}: original, page boundaries and grounded summary persist`, async () => {
      const original = await db.storage.from("materials").download(material.storage_path);
      assert.ok(original.data && !original.error);
      assert.ok(material.full_text?.length > 100);
      const fixture = docs.find((d) => d.filename.normalize("NFC") === name);
      if (fixture.pageCount) {
        assert.equal(material.page_count, fixture.pageCount);
        assert.ok(material.full_text.includes("=== Page 1 ==="));
      }
      assert.ok(material.summary_payload?.blocks.length > 0);
      const locate = createSourceLocator(material.full_text);
      const quotes = material.summary_payload.blocks.filter((b) => b.sourceQuote);
      assert.ok(quotes.length > 0);
      assert.ok(
        quotes.every((b) => locate(b.sourceQuote, b.type === "h2" ? 2 : 8)),
        "unverifiable summary citation",
      );
      if (material.summary_payload.coverage)
        assert.equal(
          material.summary_payload.coverage.processedChunks,
          material.summary_payload.coverage.totalChunks,
        );
    });
    await check(`${name}: opt-in questions have source evidence and survive reload`, async () => {
      const materialUrl = `${base.origin}/dashboard/study/${course}/${material.id}`;
      await page.goto(materialUrl);
      await page
        .getByRole("region", { name: "연습문제를 만들까요?" })
        .getByRole("button", { name: "10문제", exact: true })
        .click();
      const dialog = page.getByRole("dialog", { name: "문제 만들기" });
      await dialog.getByRole("button", { name: "10문제 만들기", exact: false }).click();
      await page.waitForURL("**/dashboard/quiz/*", { timeout: 180000 });
      const quizzes = await db
        .from("quizzes")
        .select("id,questions")
        .eq("owner_id", user)
        .eq("material_id", material.id);
      if (quizzes.error) throw quizzes.error;
      await writeFile(`${out}/quiz-${material.id}.json`, JSON.stringify(quizzes.data, null, 2));
      assert.equal(quizzes.data.length, 1);
      assert.ok(quizzes.data[0].questions.length > 0);
      const locate = createSourceLocator(material.full_text ?? "");
      assert.deepEqual(
        quizzes.data[0].questions
          .filter((q) => !q.evidence || !locate(q.evidence))
          .map((q) => q.id),
        [],
        "question citation must locate in the saved source",
      );
      await page.goto(materialUrl);
      await page
        .getByText(material.summary_payload.leadSentence, { exact: true })
        .filter({ visible: true })
        .first()
        .waitFor({ timeout: 30000 });
      await page.reload();
      await page.waitForFunction(
        (title) => document.querySelector("h1")?.textContent?.normalize("NFC") === title,
        material.title.normalize("NFC"),
      );
    });
  }
  // Keep the exact paid-call ledger before disposable-account cleanup cascades it.
  const ledger = await db
    .from("generations")
    .select(
      "id,tool,model_id,status,input_tokens,output_tokens,cache_read_tokens,cache_creation_tokens,cost_usd,error_message,payload",
    )
    .eq("owner_id", user);
  if (ledger.error) throw ledger.error;
  await writeFile(`${out}/generations.json`, JSON.stringify(ledger.data, null, 2));
  console.info(
    `METER ${ledger.data.length} recorded calls; $${ledger.data.reduce((n, g) => n + Number(g.cost_usd ?? 0), 0).toFixed(6)} estimated (not provider billing)`,
  );
  const failures = results.filter((r) => !r.ok);
  console.info(`${results.length - failures.length}/${results.length} real-file checks passed`);
  assert.equal(failures.length, 0, JSON.stringify(failures));
} finally {
  if (browser) await browser.close();
  if (user) {
    const list = await db.storage.from("materials").list(user, { limit: 1000 });
    if (list.data?.length)
      await db.storage.from("materials").remove(list.data.map((f) => `${user}/${f.name}`));
    const removed = await db.auth.admin.deleteUser(user);
    if (removed.error) {
      console.error("Cleanup failed");
      process.exitCode = 1;
    }
    console.info("CLEAN disposable PDF account and originals removed");
  }
}
