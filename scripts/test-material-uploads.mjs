// Opt-in HTTP/Storage/DB regression. Uses disposable users and synthetic source files only.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const base = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3010");
const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const users = [],
  paths = [];
let cookie = "",
  checks = 0;
function pass(message) {
  checks++;
  console.info(`PASS ${message}`);
}
async function request(path, body, expected = 200, authenticated = true) {
  const response = await fetch(new URL(path, base), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: authenticated ? cookie : "",
      origin: base.origin,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const result = await response.json();
  assert.equal(response.status, expected, `${path}: ${JSON.stringify(result)}`);
  return result;
}
async function upload(filename, mimeType, bytes, courseId) {
  const target = await request("/api/materials/upload-url", { filename, size: bytes.byteLength });
  paths.push(target.storagePath);
  const response = await fetch(target.signedUrl, {
    method: "PUT",
    headers: { "content-type": mimeType, "x-upsert": "false" },
    body: bytes,
    signal: AbortSignal.timeout(30_000),
  });
  assert.ok(response.ok, `Storage PUT ${filename}: ${response.status}`);
  return {
    target,
    body: {
      filename,
      mimeType,
      materialId: target.materialId,
      storagePath: target.storagePath,
      courseId,
      count: 2,
    },
  };
}
async function jobsFor(id) {
  for (let i = 0; i < 160; i++) {
    const result = await admin
      .from("jobs")
      .select("tool,status,error_message")
      .eq("owner_id", users[0])
      .eq("material_id", id);
    if (result.error) throw result.error;
    if (
      result.data.length === 2 &&
      result.data.every((job) => ["done", "error", "cancelled"].includes(job.status))
    )
      return result.data;
    await delay(1500);
  }
  throw new Error("Timed out waiting for upload analysis");
}
try {
  await request("/api/materials/upload-url", { filename: "lecture.pdf" }, 401, false);
  pass("anonymous uploads require login");
  for (let index = 0; index < 2; index++) {
    const email = `arch-upload-${randomUUID()}@example.invalid`,
      password = randomBytes(24).toString("base64url");
    const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (made.error) throw made.error;
    users.push(made.data.user.id);
    if (index === 0) {
      const jar = new Map();
      const client = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        {
          cookies: {
            getAll: () => [...jar.values()],
            setAll: (values) => {
              for (const value of values) jar.set(value.name, value);
            },
          },
        },
      );
      const signed = await client.auth.signInWithPassword({ email, password });
      if (signed.error) throw signed.error;
      cookie = [...jar.values()].map(({ name, value }) => `${name}=${value}`).join("; ");
    }
  }
  for (const body of [
    { filename: "empty.pdf", size: 0 },
    { filename: "large.pdf", size: 60 * 1024 * 1024 + 1 },
    { filename: "old.hwp", size: 10 },
    { filename: "program.exe", size: 10 },
  ])
    await request("/api/materials/upload-url", body, 422);
  pass("empty, oversize and unsupported files fail before Storage upload");
  const courseIds = [];
  for (const owner_id of users) {
    const course = await admin
      .from("courses")
      .insert({ owner_id, name: "가상 업로드 검증", category: "personal" })
      .select("id")
      .single();
    if (course.error) throw course.error;
    courseIds.push(course.data.id);
  }
  const valid = await upload(
    "한글 공백 포함 자료.PPTX",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    await readFile(new URL("../src/test/fixtures/release-example.pptx", import.meta.url)),
    courseIds[0],
  );
  await request(
    "/api/materials/finalize",
    { ...valid.body, storagePath: `${users[1]}/private.pdf` },
    403,
  );
  await request("/api/materials/finalize", { ...valid.body, courseId: courseIds[1] }, 404);
  pass("foreign Storage paths and foreign courses are rejected");
  await request("/api/materials/finalize", valid.body);
  const validJobs = await jobsFor(valid.target.materialId);
  for (const job of validJobs)
    assert.equal(job.status, "done", `${job.tool}: ${job.error_message}`);
  const material = await admin
    .from("materials")
    .select("full_text,summary_payload,storage_path")
    .eq("id", valid.target.materialId)
    .eq("owner_id", users[0])
    .single();
  if (material.error) throw material.error;
  assert.ok(material.data.full_text.includes("후입선출"));
  assert.ok(material.data.summary_payload?.blocks.length > 0);
  const quiz = await admin
    .from("quizzes")
    .select("question_count")
    .eq("material_id", valid.target.materialId)
    .eq("owner_id", users[0]);
  if (quiz.error) throw quiz.error;
  assert.ok(quiz.data.some((item) => item.question_count > 0));
  pass(
    "PPTX with Korean filename completes Storage, extraction, summary, quiz and database persistence",
  );
  for (const fixture of [
    { filename: "whitespace.txt", mime: "text/plain", bytes: new TextEncoder().encode(" \n\t ") },
    { filename: "corrupt.pdf", mime: "application/pdf", bytes: new Uint8Array([1, 2, 3]) },
  ]) {
    const failed = await upload(fixture.filename, fixture.mime, fixture.bytes, courseIds[0]);
    await request("/api/materials/finalize", failed.body);
    const jobs = await jobsFor(failed.target.materialId);
    assert.ok(jobs.every((job) => job.status === "error"));
    const saved = await admin
      .from("materials")
      .select("full_text,summary_payload,storage_path")
      .eq("id", failed.target.materialId)
      .eq("owner_id", users[0])
      .single();
    if (saved.error) throw saved.error;
    assert.equal(saved.data.summary_payload, null);
    const original = await admin.storage.from("materials").download(saved.data.storage_path);
    assert.ok(original.data && !original.error);
    pass(`${fixture.filename} preserves the original and stops both generation jobs`);
  }
  console.info(`${checks} material upload checks passed`);
} finally {
  let cleanupFailed = false;
  if (paths.length) {
    const removed = await admin.storage.from("materials").remove(paths);
    if (removed.error) {
      cleanupFailed = true;
      console.error("Storage cleanup failed", removed.error.message);
    }
  }
  for (const owner of users) {
    const removed = await admin.auth.admin.deleteUser(owner);
    if (removed.error) {
      cleanupFailed = true;
      console.error("Temporary account cleanup failed", removed.error.message);
    }
  }
  if (cleanupFailed) process.exitCode = 1;
  else console.info("CLEAN disposable upload accounts and Storage objects removed");
}
