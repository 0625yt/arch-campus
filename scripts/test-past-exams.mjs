// Actual upload, extraction and browser regression. Disposable account only.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";

const base = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3015");
const output = process.env.PAST_EXAM_OUTPUT ?? ".tmp/past-exams";
await mkdir(output, { recursive: true });
const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } },
);
const synthetic =
  "=== Page 1 ===\n문항 1. 다음 다섯 보기에서 소수인 수를 모두 고르시오.\n① 2 ② 4 ③ 6 ④ 8 ⑤ 11\n[정답] ①, ⑤ [해설] 2와 11은 약수가 둘인 소수이다.\n문항 2. 빛이 진공에서 이동하는 속력을 나타내는 기호를 쓰시오.\n[정답] c\n[해설] 이 자료에서는 광속의 기호를 c로 정의한다.\n문항 3. 근거를 평가하는 사고가 중요한 이유를 한 문단으로 설명하시오.\n[정답] 근거가 주장을 지지하는지 확인해야 타당한 판단을 할 수 있다.\n[해설] 원문의 이유와 예시를 연결해 작성한다.";
const text = process.env.PAST_EXAM_SOURCE_FILE
  ? await readFile(process.env.PAST_EXAM_SOURCE_FILE, "utf8")
  : synthetic;
const expected = Number(process.env.PAST_EXAM_EXPECTED ?? 3);
let otherOwner;
let owner,
  browser,
  cookie = "",
  checks = 0;
const paths = [];
const pass = (s) => {
  checks++;
  console.info(`PASS ${s}`);
};
async function request(path, body) {
  const r = await fetch(new URL(path, base), {
    method: "POST",
    headers: { cookie, origin: base.origin, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  const b = await r.json();
  assert.equal(r.status, 200, JSON.stringify(b));
  assert.equal(b.ok, true);
  return b;
}
async function waitJob(id) {
  for (let i = 0; i < 60; i++) {
    const r = await db
      .from("jobs")
      .select("status,result,error_message")
      .eq("id", id)
      .eq("owner_id", owner)
      .single();
    if (r.error) throw r.error;
    if (r.data.status === "done") return r.data;
    if (r.data.status === "error") throw new Error(r.data.error_message);
    await delay(1000);
  }
  throw new Error("extraction did not complete");
}
try {
  const email = `arch-past-exam-${randomUUID()}@example.invalid`,
    password = randomBytes(24).toString("base64url");
  const u = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (u.error) throw u.error;
  owner = u.data.user.id;
  await db
    .from("profiles")
    .update({
      display_name: "기출 검사",
      university: "검증 대학교",
      department: "검증 학과",
      year: 1,
    })
    .eq("id", owner);
  const jar = new Map();
  const auth = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => [...jar.values()],
        setAll: (xs) =>
          xs.forEach((x) => {
            jar.set(x.name, x);
          }),
      },
    },
  );
  const signed = await auth.auth.signInWithPassword({ email, password });
  if (signed.error) throw signed.error;
  cookie = [...jar.values()].map((x) => `${x.name}=${x.value}`).join("; ");
  const c = await db
    .from("courses")
    .insert({ owner_id: owner, name: "원문 기출 검사", category: "personal" })
    .select("id")
    .single();
  if (c.error) throw c.error;
  const bytes = new TextEncoder().encode(text);
  const up = await request("/api/materials/upload-url", {
    filename: "기출 원문.txt",
    size: bytes.length,
  });
  paths.push(up.storagePath);
  const put = await fetch(up.signedUrl, {
    method: "PUT",
    headers: { "content-type": "text/plain", "x-upsert": "false" },
    body: bytes,
  });
  assert.ok(put.ok);
  const body = {
    storagePath: up.storagePath,
    materialId: up.materialId,
    filename: "기출 원문.txt",
    mimeType: "text/plain",
    courseId: c.data.id,
    type: "exam",
    count: 1,
  };
  const finalized = await request("/api/materials/finalize", body);
  assert.equal(finalized.jobs.summarize, undefined);
  const job = await waitJob(finalized.jobs.quiz.id);
  const q = await db
    .from("quizzes")
    .select("*")
    .eq("id", job.result.quizId)
    .eq("owner_id", owner)
    .single();
  if (q.error) throw q.error;
  assert.equal(q.data.mode, "extracted");
  const originalTotal = Number(process.env.PAST_EXAM_TOTAL ?? expected);
  assert.equal(job.result.extracted.totalQuestions, originalTotal);
  assert.equal(job.result.extracted.truncated, originalTotal > expected);
  assert.equal(q.data.question_count, expected);
  assert.ok(q.data.questions.some((q) => q.choices?.length === 5));
  assert.ok(q.data.questions.some((q) => q.answer?.includes(",")));
  pass(
    "exam upload returns all original items, including five options and multiple correct answers",
  );
  const replay = await request("/api/materials/finalize", body);
  assert.equal(replay.jobs.quiz.id, finalized.jobs.quiz.id);
  const jobs = await db
    .from("jobs")
    .select("tool")
    .eq("material_id", up.materialId)
    .eq("owner_id", owner);
  assert.deepEqual(
    jobs.data.map((j) => j.tool),
    ["quiz"],
  );
  pass(
    "lost upload response reuses the same extraction job without summary or duplicate processing",
  );
  const repeated = await request(`/api/materials/${up.materialId}/quiz`, { count: 1 });
  const again = await waitJob(repeated.jobId);
  assert.equal(
    again.result.quizId,
    q.data.id,
    "unchanged source must preserve the existing paper and its history",
  );
  const repeatQuiz = await db
    .from("quizzes")
    .select("question_count,mode")
    .eq("id", again.result.quizId)
    .single();
  assert.equal(repeatQuiz.data.question_count, expected);
  assert.equal(repeatQuiz.data.mode, "extracted");
  pass("the ordinary generation endpoint also preserves the full past paper regardless of count=1");
  browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  await ctx.addCookies(
    [...jar.values()].map((x) => ({
      name: x.name,
      value: x.value,
      url: base.origin,
      sameSite: "Lax",
      secure: base.protocol === "https:",
    })),
  );
  await ctx.addInitScript(() => {
    if ("serviceWorker" in navigator)
      Object.defineProperty(navigator.serviceWorker, "register", {
        value: () => Promise.resolve({}),
      });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const width of [390, 834, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto(`${base.origin}/dashboard/quiz/${q.data.id}`);
    await page.getByRole("heading", { name: `기출문제 ${expected}개`, exact: true }).waitFor();
    await page.locator("article[data-question-id]").first().waitFor();
    if (originalTotal > expected)
      await page
        .getByText(`전체 ${originalTotal}문항 중 처음 ${expected}문항을 가져왔어요.`, {
          exact: false,
        })
        .waitFor();
    await delay(300);
    assert.equal(await page.locator("article[data-question-id]").count(), expected);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1),
      false,
    );
    await page.screenshot({ path: `${output}/past-${width}.png` });
  }
  pass("all original items render on mobile, tablet and desktop with no horizontal overflow");
  const mc = q.data.questions.find((q) => q.kind === "multiple-choice" && q.answer?.includes(","));
  const row = page.locator(`article[data-question-id="${mc.id}"]`);
  const keys = mc.answer.split(/\s*,\s*/);
  await row.locator(`button[data-choice-key="${keys[0]}"]`).click();
  await row.getByRole("button", { name: "확인", exact: true }).click();
  await row.getByText(/✗ 본인 답/).waitFor();
  await row.getByRole("button", { name: "이 문제 다시 풀기", exact: true }).click();
  for (const key of keys) await row.locator(`button[data-choice-key="${key}"]`).click();
  await row.getByRole("button", { name: "확인", exact: true }).click();
  await row.getByText("✓ 맞췄어요", { exact: true }).waitFor();
  pass(
    "partial multiple selection is wrong and the complete answer set remains right after shuffling",
  );
  for (const [kind, label] of [
    ["short-answer", "단답형 답안"],
    ["essay", "서술형 답안"],
  ]) {
    const question = q.data.questions.find((q) => q.kind === kind);
    if (question) {
      const r = page.locator(`article[data-question-id="${question.id}"]`);
      const response =
        question.kind === "essay" && /^[OX○×]/i.test(question.answer ?? "") && question.explanation
          ? `${question.answer}\n${question.explanation}`
          : (question.answer ?? "직접 작성한 답안");
      await r.getByLabel(label, { exact: true }).fill(response);
      await r.getByRole("button", { name: "확인", exact: true }).click();
      await r.getByText(`내 답안: ${response}`, { exact: true }).waitFor();
    }
  }
  await page.getByRole("button", { name: "다시 섞어 풀기 · 답안 초기화", exact: true }).click();
  assert.equal(await page.getByText("✓ 맞췄어요", { exact: true }).count(), 0);
  assert.deepEqual(errors, []);
  pass(
    "written answers can be compared with source answers and a fresh round clears prior responses",
  );
  const endpoint = `/api/quiz/${q.data.id}/past-attempts`;
  const wrongBody = { questionId: mc.id, response: keys[0] };
  const firstAttempt = randomUUID(),
    secondAttempt = randomUUID();
  await request(endpoint, { ...wrongBody, attemptId: firstAttempt });
  await request(endpoint, { ...wrongBody, attemptId: secondAttempt });
  async function progress() {
    const r = await fetch(new URL(endpoint, base), { headers: { cookie } });
    assert.equal(r.status, 200);
    return r.json();
  }
  const before = await progress();
  const earlier = before.items.find((i) => i.questionId === mc.id);
  assert.ok(earlier.wrong >= 2);
  assert.ok(before.frequent.includes(mc.id));
  assert.ok(before.unresolved.includes(mc.id));
  await request(endpoint, { ...wrongBody, attemptId: secondAttempt });
  const replayed = await progress();
  assert.deepEqual(
    replayed.items.find((i) => i.questionId === mc.id),
    earlier,
  );
  pass("repeated errors remain visible by question and type while a network retry is counted once");
  await request(endpoint, { questionId: mc.id, response: mc.answer, attemptId: randomUUID() });
  const resolved = await progress();
  const after = resolved.items.find((i) => i.questionId === mc.id);
  assert.equal(after.wrong, earlier.wrong);
  assert.equal(after.latestCorrect, true);
  assert.ok(!resolved.unresolved.includes(mc.id));
  assert.ok(resolved.frequent.includes(mc.id));
  pass("a later correct attempt resolves the current error but keeps historical error frequency");
  const pair = q.data.questions.filter((q) => q.answer && !q.needsManualCheck).slice(0, 2);
  const concurrentId = randomUUID();
  await Promise.all(
    pair.map((item) =>
      request(endpoint, { questionId: item.id, response: item.answer, attemptId: concurrentId }),
    ),
  );
  const simultaneous = await db
    .from("quiz_attempts")
    .select("results")
    .eq("id", concurrentId)
    .eq("owner_id", owner)
    .single();
  if (simultaneous.error) throw simultaneous.error;
  assert.deepEqual(
    simultaneous.data.results.map((r) => r.questionId).sort((a, b) => a - b),
    pair.map((q) => q.id).sort((a, b) => a - b),
  );
  pass("simultaneous saves of two questions preserve both results");
  const largeId = randomUUID();
  const longResults = pair.map((item) => ({
    questionId: item.id,
    kind: item.kind,
    correct: false,
    answer: item.answer,
    submitted: "이전 답안",
    explanation: "긴 해설입니다. ".repeat(4000),
    evidence: item.sourceQuote,
    gradedAt: new Date().toISOString(),
  }));
  const seeded = await db.from("quiz_attempts").insert({
    id: largeId,
    owner_id: owner,
    quiz_id: q.data.id,
    answers: [{ questionId: pair[0].id, response: "이전 답안", revision: randomUUID() }],
    results: longResults,
    score: 0,
    total: pair.length,
    status: "completed",
  });
  if (seeded.error) throw seeded.error;
  await request(endpoint, { questionId: pair[0].id, response: pair[0].answer, attemptId: largeId });
  const longAfter = await db
    .from("quiz_attempts")
    .select("results,total")
    .eq("id", largeId)
    .eq("owner_id", owner)
    .single();
  assert.equal(longAfter.data.total, pair.length);
  assert.equal(longAfter.data.results.find((r) => r.questionId === pair[0].id).correct, true);
  pass("a long saved explanation does not create an oversized save URL or erase other answers");
  const unchecked = await db
    .from("quizzes")
    .insert({
      owner_id: owner,
      title: "정답 미제공 기출",
      mode: "extracted",
      questions: [{ ...q.data.questions[0], id: 1, answer: null, needsManualCheck: true }],
      question_count: 1,
      model_id: "fixture",
      watermark: q.data.watermark,
    })
    .select("id")
    .single();
  if (unchecked.error) throw unchecked.error;
  const pending = await request(`/api/quiz/${unchecked.data.id}/past-attempts`, {
    attemptId: randomUUID(),
    questionId: 1,
    response: "A",
  });
  assert.equal(pending.pending, true);
  const noWrong = await db
    .from("quiz_attempts")
    .select("id", { count: "exact", head: true })
    .eq("quiz_id", unchecked.data.id)
    .eq("owner_id", owner);
  assert.equal(noWrong.count, 0);
  pass("missing reference answers stay ungraded and never inflate error counts");
  const oxQuestion = {
    ...q.data.questions[0],
    id: 1,
    kind: "essay",
    stem: "다음 명제의 O/X를 판정하고 논리적 근거를 설명하시오.",
    choices: null,
    answer: "X (거짓)",
    explanation: "논리적 모순을 포함한 요구를 실현하지 못한다는 사실은 전능의 부정이 아니다.",
    sourceQuote: "논리적 모순을 포함한 요구를 실현하지 못한다는 사실은 전능의 부정이 아니다.",
    needsManualCheck: false,
  };
  const oxQuiz = await db
    .from("quizzes")
    .insert({
      owner_id: owner,
      title: "O/X 근거 설명",
      mode: "extracted",
      questions: [oxQuestion],
      question_count: 1,
      model_id: "fixture",
      watermark: q.data.watermark,
    })
    .select("id")
    .single();
  if (oxQuiz.error) throw oxQuiz.error;
  const bare = await request(`/api/quiz/${oxQuiz.data.id}/past-attempts`, {
    attemptId: randomUUID(),
    questionId: 1,
    response: "X",
  });
  assert.equal(bare.result.correct, false);
  const explained = await request(`/api/quiz/${oxQuiz.data.id}/past-attempts`, {
    attemptId: randomUUID(),
    questionId: 1,
    response: `${oxQuestion.answer}\n${oxQuestion.explanation}`,
  });
  assert.equal(explained.result.correct, true);
  pass(
    "O/X questions requiring a reason reject a bare letter and accept the source's complete explanation",
  );
  const unauthorized = await fetch(new URL(endpoint, base));
  assert.equal(unauthorized.status, 401);
  const other = await db.auth.admin.createUser({
    email: `arch-past-other-${randomUUID()}@example.invalid`,
    email_confirm: true,
  });
  if (other.error) throw other.error;
  otherOwner = other.data.user.id;
  const foreign = await db
    .from("quizzes")
    .insert({
      owner_id: otherOwner,
      title: "다른 사용자 기출",
      mode: "extracted",
      questions: q.data.questions,
      question_count: expected,
      model_id: "fixture",
      watermark: q.data.watermark,
    })
    .select("id")
    .single();
  if (foreign.error) throw foreign.error;
  const foreignRead = await fetch(new URL(`/api/quiz/${foreign.data.id}/past-attempts`, base), {
    headers: { cookie },
  });
  assert.equal(foreignRead.status, 404);
  const foreignWrite = await fetch(new URL(`/api/quiz/${foreign.data.id}/past-attempts`, base), {
    method: "POST",
    headers: { cookie, origin: base.origin, "content-type": "application/json" },
    body: JSON.stringify({ questionId: mc.id, response: mc.answer, attemptId: randomUUID() }),
  });
  assert.equal(foreignWrite.status, 404);
  pass("anonymous users and another user's paper cannot read or modify this error history");
  await page.reload();
  await page.getByRole("button", { name: /2회 이상 틀린 문제/ }).click();
  await delay(200);
  assert.ok((await page.locator("article[data-question-id]").count()) >= 1);
  pass("error history survives reload and starts a practice round with frequent mistakes only");

  const g = await db.from("generations").select("tool,model_id,cost_usd").eq("owner_id", owner);
  assert.ok(
    g.data.every(
      (x) =>
        x.tool === "exam-extract" &&
        x.model_id === "local/past-exam-v1" &&
        Number(x.cost_usd) === 0,
    ),
  );
  await writeFile(
    `${output}/checks.json`,
    JSON.stringify({ checks: checks + 1, expected, generations: g.data }, null, 2),
  );
  pass("structured past papers need no paid generation, OCR repetition or answer guessing");
  console.info(`${checks} past exam checks passed`);
} finally {
  await browser?.close();
  if (paths.length) await db.storage.from("materials").remove(paths);
  if (otherOwner) await db.auth.admin.deleteUser(otherOwner);
  if (owner) {
    const r = await db.auth.admin.deleteUser(owner);
    if (r.error) {
      console.error("Temporary account cleanup failed");
      process.exitCode = 1;
    }
  }
  console.info("CLEAN temporary past-exam account and uploads removed");
}
