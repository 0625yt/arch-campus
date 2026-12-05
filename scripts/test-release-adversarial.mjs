// Real API/Storage failure cases. No existing user's records are changed.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { PDFDocument, StandardFonts } from "pdf-lib";

const base = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3015");
const out = process.env.RELEASE_OUTPUT_DIR ?? ".tmp/release-2026-10-19/adversarial";
await mkdir(out, { recursive: true });
const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
);
const users = [],
  cookies = [],
  checks = [],
  pending = [];
const txt = new TextEncoder();
async function request(path, body, expected = 200, owner = 0, retry = 0) {
  const r = await fetch(new URL(path, base), {
    method: "POST",
    headers: {
      cookie: cookies[owner] ?? "",
      origin: base.origin,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(90000),
  });
  const b = await r.json();
  if (r.status === 429 && expected !== 429 && retry < 3) {
    const seconds = Math.max(
      1,
      Math.min(65, Number(b.retryAfterSec ?? r.headers.get("retry-after") ?? 15)),
    );
    console.info(`WAIT request limit ${seconds}s`);
    await delay((seconds + 1) * 1000);
    return request(path, body, expected, owner, retry + 1);
  }
  assert.equal(r.status, expected, `${path}: ${JSON.stringify(b)}`);
  return b;
}
async function check(name, fn) {
  try {
    await fn();
    checks.push({ name, ok: true });
    console.info(`PASS ${name}`);
  } catch (e) {
    checks.push({ name, ok: false, error: e.message });
    console.info(`FAIL ${name}: ${e.message}`);
  }
  await writeFile(`${out}/checks.json`, JSON.stringify(checks, null, 2));
}
async function upload(filename, mimeType, bytes, courseId) {
  const target = await request("/api/materials/upload-url", {
    filename,
    size: Math.max(bytes.length, 1),
  });
  assert.ok(!target.storagePath.includes(filename));
  const put = await fetch(target.signedUrl, {
    method: "PUT",
    headers: { "content-type": mimeType, "x-upsert": "false" },
    body: bytes,
  });
  assert.ok(put.ok, `Storage upload ${put.status}`);
  return {
    materialId: target.materialId,
    storagePath: target.storagePath,
    filename,
    mimeType,
    courseId,
    count: 2,
  };
}
async function failedMaterial(body, expectOriginal = true) {
  await request("/api/materials/finalize", body);
  pending.push({ body, expectOriginal });
}
async function waitJobs(id) {
  let rows = [];
  for (let i = 0; i < 150; i++) {
    const r = await db
      .from("jobs")
      .select("status,error_message,tool")
      .eq("owner_id", users[0])
      .eq("material_id", id);
    if (r.error) throw r.error;
    rows = r.data;
    if (rows.length === 2 && rows.every((j) => ["done", "error", "cancelled"].includes(j.status)))
      return rows;
    await delay(1000);
  }
  throw new Error(`Jobs did not settle: ${JSON.stringify(rows)}`);
}
try {
  for (let i = 0; i < 2; i++) {
    const email = `arch-adversarial-${randomUUID()}@example.invalid`,
      password = randomBytes(24).toString("base64url");
    const made = await db.auth.admin.createUser({ email, password, email_confirm: true });
    if (made.error) throw made.error;
    users.push(made.data.user.id);
    const jar = new Map();
    const client = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        cookies: {
          getAll: () => [...jar.values()],
          setAll: (a) =>
            a.forEach((v) => {
              jar.set(v.name, v);
            }),
        },
      },
    );
    const signed = await client.auth.signInWithPassword({ email, password });
    if (signed.error) throw signed.error;
    cookies.push([...jar.values()].map((v) => `${v.name}=${v.value}`).join("; "));
  }
  const courseIds = [];
  for (const owner_id of users) {
    const r = await db
      .from("courses")
      .insert({ owner_id, name: "배포 실패 경로 검증", category: "personal" })
      .select("id")
      .single();
    if (r.error) throw r.error;
    courseIds.push(r.data.id);
  }
  await check("anonymous upload and finalize requests are denied", async () => {
    await request("/api/materials/upload-url", { filename: "test.pdf", size: 1 }, 401, -1);
    await request("/api/materials/finalize", {}, 401, -1);
  });
  await check("zero/over-limit/unsupported and malformed upload inputs are rejected", async () => {
    for (const body of [
      { filename: "x.pdf", size: 0 },
      { filename: "x.pdf", size: 60 * 1024 * 1024 + 1 },
      { filename: "x.exe", size: 5 },
      { filename: "x.hwp", size: 5 },
    ])
      await request("/api/materials/upload-url", body, 422);
    await request("/api/materials/upload-url", { filename: "x.pdf", size: -1 }, 400);
    await request("/api/materials/upload-url", { filename: "x.pdf", size: "many" }, 400);
  });
  const whitespace = await upload(
    "재시도 한글 자료.txt".normalize("NFD"),
    "text/plain",
    txt.encode(" \n\t "),
    courseIds[0],
  );
  await check("foreign original and course cannot be attached", async () => {
    await request(
      "/api/materials/finalize",
      { ...whitespace, storagePath: `${users[1]}/other.txt` },
      403,
    );
    await request("/api/materials/finalize", { ...whitespace, courseId: courseIds[1] }, 404);
  });
  await failedMaterial(whitespace);
  await check(
    "owner-prefixed traversal and encoded paths cannot reach another object",
    async () => {
      for (const storagePath of [
        `${users[0]}/../${users[1]}/private.txt`,
        `${users[0]}/%2e%2e/private.txt`,
      ])
        await request(
          "/api/materials/finalize",
          { ...whitespace, materialId: randomUUID(), storagePath },
          403,
        );
    },
  );
  await check("forged owned rows cannot sign or delete another owner's original", async () => {
    const foreignPath = `${users[1]}/${randomUUID()}.txt`,
      forgedId = randomUUID();
    const original = await db.storage
      .from("materials")
      .upload(foreignPath, txt.encode("Private fixture belonging to the other test account"));
    if (original.error) throw original.error;
    const m = await db.from("materials").insert({
      id: forgedId,
      owner_id: users[0],
      course_id: courseIds[0],
      title: "가상 경로 위조",
      type: "lecture",
      storage_path: foreignPath,
    });
    if (m.error) throw m.error;
    const r = await fetch(new URL(`/api/materials/${forgedId}/original-url`, base), {
      headers: { cookie: cookies[0] },
    });
    assert.equal(r.status, 403);
    const removed = await fetch(new URL(`/api/materials/${forgedId}`, base), {
      method: "DELETE",
      headers: { cookie: cookies[0], origin: base.origin },
    });
    assert.equal(removed.status, 200);
    const kept = await db.storage.from("materials").download(foreignPath);
    assert.ok(kept.data && !kept.error);
  });
  await check(
    "lost finalize response can be retried without duplicate records or raw SQL errors",
    async () => {
      const repeated = await request("/api/materials/finalize", whitespace);
      assert.equal(repeated.materialId, whitespace.materialId);
      const rows = await db
        .from("materials")
        .select("id")
        .eq("owner_id", users[0])
        .eq("id", whitespace.materialId);
      assert.equal(rows.data.length, 1);
      const jobs = await db
        .from("jobs")
        .select("id")
        .eq("owner_id", users[0])
        .eq("material_id", whitespace.materialId);
      assert.equal(jobs.data.length, 2);
    },
  );
  const goodPdf = await PDFDocument.create();
  const font = await goodPdf.embedFont(StandardFonts.Helvetica);
  goodPdf
    .addPage()
    .drawText("A stack removes the last item first. A queue removes the first item first.", {
      font,
      size: 12,
    });
  const validPdf = await goodPdf.save();
  const emptyPdf = await PDFDocument.create();
  emptyPdf.addPage();
  const cases = [
    ["실제 0바이트.txt", "text/plain", new Uint8Array()],
    ["손상된 PDF.pdf", "application/pdf", txt.encode("%PDF-1.7\nThis is not a complete PDF.")],
    [
      "PDF로 이름만 바꾼 문서.pdf",
      "application/pdf",
      await readFile("src/test/fixtures/study-example.docx"),
    ],
    ["빈 페이지.pdf", "application/pdf", await emptyPdf.save()],
    [
      "손상된 Office.docx",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      txt.encode("not a zip document"),
    ],
  ];
  for (const [filename, mime, bytes] of cases) {
    await check(`${filename}: accepted original is not mistaken for readable content`, async () => {
      const body = await upload(filename, mime, bytes, courseIds[0]);
      await failedMaterial(body);
    });
  }
  const absent = {
    materialId: randomUUID(),
    filename: "존재하지않음.txt",
    mimeType: "text/plain",
    storagePath: `${users[0]}/${randomUUID()}.txt`,
    courseId: courseIds[0],
  };
  await failedMaterial(absent, false);
  const pdf = await upload("첫째.pdf", "application/pdf", validPdf, courseIds[0]);
  const badPdf = await upload(
    "둘째 손상.pdf",
    "application/pdf",
    new Uint8Array([1, 2, 3]),
    courseIds[0],
  );
  const text = await upload(
    "메모.txt",
    "text/plain",
    txt.encode("강의의 유효한 본문이다. 스택은 후입선출 자료구조다."),
    courseIds[0],
  );
  const source = (b) => ({
    storagePath: b.storagePath,
    filename: b.filename,
    mimeType: b.mimeType,
  });
  await check("mixed PDF/text, one-file merge and more than ten files are rejected", async () => {
    await request(
      "/api/materials/finalize-merged",
      { materialId: randomUUID(), courseId: courseIds[0], sources: [source(pdf), source(text)] },
      422,
    );
    await request(
      "/api/materials/finalize-merged",
      { materialId: randomUUID(), courseId: courseIds[0], sources: [source(pdf)] },
      400,
    );
    await request(
      "/api/materials/finalize-merged",
      { materialId: randomUUID(), courseId: courseIds[0], sources: Array(11).fill(source(pdf)) },
      400,
    );
  });
  const mergeId = randomUUID();
  await request("/api/materials/finalize-merged", {
    materialId: mergeId,
    courseId: courseIds[0],
    sources: [source(pdf), source(badPdf)],
    count: 2,
  });
  pending.push({
    body: { materialId: mergeId, storagePath: pdf.storagePath, filename: "부분 손상 PDF 병합" },
    expectOriginal: true,
  });
  await check("failed second PDF cannot become a successful partial merge", async () => {
    const jobs = await waitJobs(mergeId);
    assert.ok(jobs.every((j) => j.status === "error"));
  });
  for (const { body, expectOriginal } of pending) {
    await check(
      `${body.filename}: failure preserves originals, produces no fabricated summary or quiz`,
      async () => {
        const jobs = await waitJobs(body.materialId);
        assert.ok(
          jobs.every((j) => j.status === "error"),
          JSON.stringify(jobs),
        );
        const m = await db
          .from("materials")
          .select("full_text,summary_payload")
          .eq("owner_id", users[0])
          .eq("id", body.materialId)
          .single();
        if (m.error) throw m.error;
        assert.equal(m.data.summary_payload, null);
        const q = await db
          .from("quizzes")
          .select("id")
          .eq("owner_id", users[0])
          .eq("material_id", body.materialId);
        assert.equal(q.data.length, 0);
        if (expectOriginal) {
          const r = await db.storage.from("materials").download(body.storagePath);
          assert.ok(r.data && !r.error);
        }
      },
    );
  }
  if (process.env.RUN_RELEASE_MERGE_AI === "1") {
    const second = await PDFDocument.create();
    const font = await second.embedFont(StandardFonts.Helvetica);
    second
      .addPage()
      .drawText(
        "Binary search requires sorted data. It halves the search range. Linear search checks each item in order.",
        { font, size: 10 },
      );
    const another = await upload(
      "둘째 정상.pdf",
      "application/pdf",
      await second.save(),
      courseIds[0],
    );
    const md = await upload(
      "추가 설명.md",
      "text/markdown",
      txt.encode(
        "큐는 먼저 넣은 원소를 먼저 꺼내는 선입선출 자료구조다. 배열은 인덱스로 원소에 접근한다. 연결 리스트는 노드와 다음 노드의 참조로 연결된다.",
      ),
      courseIds[0],
    );
    for (const [label, sources, pageCount, terms] of [
      ["two valid PDFs", [source(pdf), source(another)], 2, ["stack", "Binary search"]],
      ["TXT and MD", [source(text), source(md)], null, ["후입선출", "선입선출"]],
    ]) {
      await check(
        `${label}: merge preserves both sources, original and real summary/quiz`,
        async () => {
          const id = randomUUID();
          await request("/api/materials/finalize-merged", {
            materialId: id,
            courseId: courseIds[0],
            sources,
            count: 2,
          });
          const jobs = await waitJobs(id);
          assert.ok(
            jobs.every((j) => j.status === "done"),
            JSON.stringify(jobs),
          );
          const m = await db
            .from("materials")
            .select("full_text,page_count,summary_payload,storage_path")
            .eq("owner_id", users[0])
            .eq("id", id)
            .single();
          if (m.error) throw m.error;
          assert.equal(m.data.page_count, pageCount);
          for (const term of terms) assert.ok(m.data.full_text.includes(term), `missing ${term}`);
          assert.ok(m.data.summary_payload?.blocks.length > 0);
          const q = await db
            .from("quizzes")
            .select("question_count")
            .eq("owner_id", users[0])
            .eq("material_id", id);
          assert.equal(q.data.length, 1);
          assert.ok(q.data[0].question_count > 0);
          const saved = await db.storage.from("materials").download(m.data.storage_path);
          assert.ok(saved.data && !saved.error);
          if (pageCount)
            assert.equal(
              (await PDFDocument.load(await saved.data.arrayBuffer())).getPageCount(),
              pageCount,
            );
        },
      );
    }
  }
  const failures = checks.filter((c) => !c.ok);
  console.info(`${checks.length - failures.length}/${checks.length} adversarial checks passed`);
  assert.equal(failures.length, 0, JSON.stringify(failures));
} finally {
  for (const user of users) {
    const files = await db.storage.from("materials").list(user, { limit: 1000 });
    if (files.data?.length)
      await db.storage.from("materials").remove(files.data.map((f) => `${user}/${f.name}`));
    const r = await db.auth.admin.deleteUser(user);
    if (r.error) {
      console.error("Cleanup failed");
      process.exitCode = 1;
    }
  }
  console.info("CLEAN disposable adversarial accounts and originals removed");
}
