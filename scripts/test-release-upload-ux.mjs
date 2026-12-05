// Real signed uploads with injected transport failures at the browser boundary.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const base = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3015");
const out = process.env.RELEASE_OUTPUT_DIR ?? ".tmp/release-2026-10-19/upload-ux";
await mkdir(out, { recursive: true });
const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
);
let user, browser;
const checks = [];
async function check(name, fn) {
  await fn();
  checks.push(name);
  console.info(`PASS ${name}`);
  await writeFile(`${out}/checks.json`, JSON.stringify(checks, null, 2));
}
try {
  const email = `arch-upload-ux-${randomUUID()}@example.invalid`,
    password = randomBytes(24).toString("base64url");
  const made = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw made.error;
  user = made.data.user.id;
  await db
    .from("profiles")
    .update({
      display_name: "업로드 복구 검증",
      university: "검증 대학",
      department: "검증 학과",
      year: 1,
    })
    .eq("id", user);
  const created = await db
    .from("courses")
    .insert({ owner_id: user, name: "업로드 사용자 복구 검증", category: "personal" })
    .select("id")
    .single();
  if (created.error) throw created.error;
  const course = created.data.id;
  const jar = new Map();
  const auth = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => [...jar.values()],
        setAll: (values) => {
          for (const v of values) jar.set(v.name, v);
        },
      },
    },
  );
  const signed = await auth.auth.signInWithPassword({ email, password });
  if (signed.error) throw signed.error;
  browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies(
    [...jar.values()].map(({ name, value }) => ({
      name,
      value,
      domain: base.hostname,
      path: "/",
      secure: base.protocol === "https:",
      sameSite: "Lax",
    })),
  );
  const page = await ctx.newPage();
  const text = await readFile(".tmp/release-2026-10-19/fixtures/한글 메모.txt".normalize("NFD"));
  const file = (name) => ({ name, mimeType: "text/plain", buffer: text });
  const open = async () => {
    await page.goto(`${base.origin}/dashboard/study/${course}`);
    await page.waitForFunction(() => {
      const f = document.querySelector('#upload-zone input[type="file"]');
      return f && !f.disabled;
    });
  };
  const idle = () =>
    page.waitForFunction(
      () => document.querySelector("#upload-zone")?.getAttribute("aria-busy") === "false",
      undefined,
      { timeout: 150000 },
    );
  let signedRequests = 0;
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/materials/upload-url") signedRequests++;
  });
  await check(
    "the jobs dock stays compact and can be expanded by keyboard on all three screens",
    async () => {
      await page.route("**/api/jobs/active", (route) =>
        route.fulfill({
          json: {
            ok: true,
            jobs: [1, 2, 3, 4].map((i) => ({
              id: `dock-probe-${i}`,
              tool: "summarize",
              toolLabel: "요약",
              status: "running",
              materialId: null,
              materialTitle: "긴 자료를 처리하고 있어요",
              courseId: null,
              createdAt: new Date().toISOString(),
              startedAt: new Date().toISOString(),
            })),
          },
        }),
      );
      for (const width of [390, 834, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        await open();
        const toggle = page.getByRole("button", { name: /진행 중 4건/ });
        await expect(toggle).toHaveAttribute("aria-expanded", "false");
        const compact = await toggle.boundingBox();
        assert.ok(compact.height < 60);
        await toggle.focus();
        await page.keyboard.press("Space");
        await expect(toggle).toHaveAttribute("aria-expanded", "true");
        const list = page.locator("#active-job-list");
        await expect(list).toBeVisible();
        assert.ok((await list.boundingBox()).height <= 321);
        await page.keyboard.press("Enter");
        await expect(list).toBeHidden();
        await page.screenshot({ path: `${out}/dock-${width}.png` });
      }
      await page.unroute("**/api/jobs/active");
      await page.setViewportSize({ width: 390, height: 844 });
    },
  );
  await open();
  await check("cancelling a selection makes no Storage or generation request", async () => {
    await page.locator('input[type="file"]').setInputFiles(file("취소할 파일.txt"));
    await page.getByRole("button", { name: "취소", exact: true }).click();
    assert.equal(signedRequests, 0);
    assert.equal(await page.locator('input[type="file"]').isEnabled(), true);
  });
  const finalizes = [];
  let lost = false;
  await page.route("**/api/materials/finalize", async (route) => {
    finalizes.push(route.request().postDataJSON());
    if (!lost) {
      lost = true;
      const r = await route.fetch();
      assert.equal(r.status(), 200);
      await route.abort("failed");
    } else await route.continue();
  });
  await check(
    "a lost successful finalize response retries the same ID and creates one material",
    async () => {
      await page.locator('input[type="file"]').setInputFiles(file("응답 유실.txt"));
      await page.getByRole("button", { name: "올리기", exact: true }).click();
      await idle();
      assert.equal(finalizes.length, 2);
      assert.deepEqual(finalizes[0], finalizes[1]);
      const m = await db.from("materials").select("id").eq("owner_id", user);
      assert.equal(m.data.length, 1);
      assert.equal(await page.getByText("업로드 실패", { exact: true }).count(), 0);
    },
  );
  await page.unroute("**/api/materials/finalize");
  await open();
  let limited = false;
  await page.route("**/api/materials/finalize", async (route) => {
    if (!limited) {
      limited = true;
      await route.fulfill({
        status: 429,
        json: { ok: false, error: "요청이 잠시 몰렸어요.", retryAfterSec: 1 },
      });
    } else await route.continue();
  });
  await check(
    "a short 429 displays a wait message and continues without uploading the file again",
    async () => {
      const before = signedRequests;
      await page.locator('input[type="file"]').setInputFiles(file("요청 제한 뒤 재개.txt"));
      await page.getByRole("button", { name: "올리기", exact: true }).click();
      await page.getByText(/1초 후 이 파일의 등록을 이어갑니다/).waitFor();
      await idle();
      assert.equal(signedRequests - before, 1);
      const m = await db.from("materials").select("id").eq("owner_id", user);
      assert.equal(m.data.length, 2);
    },
  );
  await page.unroute("**/api/materials/finalize");
  await open();
  let failedPut = false;
  await page.route("**/storage/v1/object/upload/sign/**", async (route) => {
    if (!failedPut && route.request().method() === "PUT") {
      failedPut = true;
      await route.abort("failed");
    } else await route.continue();
  });
  await check(
    "one failed Storage upload does not discard the next file or leave the input busy",
    async () => {
      await page
        .locator('input[type="file"]')
        .setInputFiles([file("연결 실패 파일.txt"), file("계속 등록할 파일.txt")]);
      await page.getByRole("button", { name: "2개 올리기", exact: true }).click();
      await idle();
      assert.equal(failedPut, true);
      assert.equal(await page.locator('input[type="file"]').isEnabled(), true);
      const m = await db.from("materials").select("id").eq("owner_id", user);
      assert.equal(m.data.length, 3);
      await page.getByText(/연결 실패 파일\.txt/).waitFor();
      await page
        .getByText("파일을 보내는 중 연결이 끊겼어요. 같은 파일을 다시 선택해 주세요.", {
          exact: true,
        })
        .waitFor();
      await page.screenshot({ path: `${out}/mixed-failure-mobile.png`, fullPage: true });
    },
  );
  let jobs = [];
  for (let i = 0; i < 300; i++) {
    const r = await db
      .from("jobs")
      .select("id,tool,status,error_message,material_id")
      .eq("owner_id", user);
    if (r.error) throw r.error;
    jobs = r.data;
    if (jobs.length === 6 && jobs.every((j) => ["done", "error", "cancelled"].includes(j.status)))
      break;
    await delay(2000);
  }
  await writeFile(`${out}/jobs.json`, JSON.stringify(jobs, null, 2));
  await check(
    "recovered registrations finish exactly six real jobs without duplicated paid work",
    async () => {
      assert.equal(jobs.length, 6);
      assert.ok(
        jobs.every((j) => j.status === "done"),
        JSON.stringify(jobs),
      );
    },
  );
  console.info(`${checks.length} real upload UX checks passed`);
} finally {
  if (browser) await browser.close();
  if (user) {
    const files = await db.storage.from("materials").list(user, { limit: 1000 });
    if (files.data?.length)
      await db.storage.from("materials").remove(files.data.map((f) => `${user}/${f.name}`));
    const r = await db.auth.admin.deleteUser(user);
    if (r.error) {
      console.error("Cleanup failed");
      process.exitCode = 1;
    }
  }
  console.info("CLEAN upload UX account and originals removed");
}
