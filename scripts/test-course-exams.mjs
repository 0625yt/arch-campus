// Opt-in API/browser regression; attached PDF text is used only when EXAM_FIXTURE_DIR is set.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { emptyExamProfile, parseExamInstructions } from "../src/lib/course-exam.ts";
import { examFixtures, professorExample } from "../src/lib/eval/fixtures/course-exam.ts";

const base = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3012");
const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const users = [];
let cookie = "",
  jar = new Map(),
  checks = 0;
const pass = (s) => {
  checks++;
  console.info(`PASS ${s}`);
};
async function request(path, method = "GET", body, expected = 200, auth = true) {
  const r = await fetch(new URL(path, base), {
    method,
    headers: {
      cookie: auth ? cookie : "",
      origin: base.origin,
      "content-type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(60000),
  });
  const b = await r.json();
  assert.equal(r.status, expected, `${path}: ${JSON.stringify(b)}`);
  return b;
}
try {
  for (let i = 0; i < 2; i++) {
    const email = `arch-exam-${randomUUID()}@example.invalid`,
      password = randomBytes(24).toString("base64url");
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error) throw created.error;
    users.push(created.data.user.id);
    if (!i) {
      const seeded = await admin
        .from("profiles")
        .update({
          display_name: "검증 사용자",
          university: "검증 대학교",
          department: "검증 학과",
          year: 1,
        })
        .eq("id", created.data.user.id);
      if (seeded.error) throw seeded.error;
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
      cookie = [...jar.values()].map((v) => `${v.name}=${v.value}`).join("; ");
    }
  }
  const course = randomUUID(),
    foreign = randomUUID();
  let r = await admin.from("courses").insert([
    { id: course, owner_id: users[0], name: "시험 대비 검증 전용", category: "personal" },
    { id: foreign, owner_id: users[1], name: "소유권 검증", category: "personal" },
  ]);
  if (r.error) throw r.error;
  const materials = [];
  for (let index = 0; index < examFixtures.length; index++) {
    const m = examFixtures[index],
      doc = process.env.EXAM_FIXTURE_DIR
        ? JSON.parse(
            await readFile(`${process.env.EXAM_FIXTURE_DIR}/parsed-${index + 1}.json`, "utf8"),
          )
        : null;
    materials.push({
      id: randomUUID(),
      owner_id: users[0],
      course_id: course,
      type: "lecture",
      title: doc?.filename ?? m.title,
      full_text:
        doc?.text ??
        "=== Page 1 ===\n사고와 표현 학습은 주어진 글의 화제와 주장을 구별하고 근거를 파악하는 활동을 포함한다. 주제문은 글쓴이의 핵심 주장을 한 문장으로 표현한다.",
      page_count: doc?.pageCount ?? 1,
      mime_type: "application/pdf",
    });
  }
  r = await admin.from("materials").insert(materials);
  if (r.error) throw r.error;
  const alien = randomUUID();
  r = await admin.from("materials").insert({
    id: alien,
    owner_id: users[1],
    course_id: foreign,
    type: "lecture",
    title: "다른 사용자 자료",
    full_text: "다른 사용자의 본문입니다.",
  });
  if (r.error) throw r.error;
  const path = `/api/courses/${course}`;
  await request(`${path}/exam-profile`, "GET", undefined, 401, false);
  await request(`/api/courses/${foreign}/exam-profile`, "GET", undefined, 404);
  pass("authentication and cross-owner reads blocked");
  const initial = await request(`${path}/exam-profile`);
  assert.equal(initial.profile.revision, 0);
  const parsed = parseExamInstructions(
    professorExample,
    materials.map((m) => ({ ...m, readable: true })),
  );
  assert.equal(parsed.items.length, 9);
  assert.deepEqual(parsed.warnings, []);
  let profile = {
    ...emptyExamProfile(),
    professorInstructions: professorExample,
    defaultRequest:
      "지문을 실제로 읽고 적용하는 연습을 하고, 헷갈리는 개념의 차이를 공부할 수 있게 해주세요.",
    items: parsed.items,
    totalPoints: parsed.totalPoints,
  };
  await request(
    `${path}/exam-profile`,
    "PUT",
    { ...profile, items: [{ ...profile.items[0], materialIds: [alien] }] },
    400,
  );
  pass("foreign material cannot be saved");
  const saved = await request(`${path}/exam-profile`, "PUT", profile);
  profile = saved.profile;
  assert.equal(profile.revision, 1);
  const loaded = await request(`${path}/exam-profile`);
  assert.equal(loaded.profile.defaultRequest, profile.defaultRequest);
  assert.deepEqual(loaded.profile.items, profile.items);
  pass("course defaults, points, forms and bindings survive reload");
  await request(`${path}/exam-profile`, "PUT", { ...profile, revision: 0 }, 409);
  await request(`${path}/exam-practice`, "POST", { revision: 9, allowPartial: true }, 409);
  pass("stale saves and generation snapshots rejected");
  await request(`${path}/exam-practice`, "POST", { revision: 1, allowPartial: false }, 422);
  pass("missing week 5 and AI assignment sources block a full exam");
  const previous = profile;
  profile = (await request(`${path}/exam-profile`, "PUT", { ...profile, totalPoints: 31 })).profile;
  await request(
    `${path}/exam-practice`,
    "POST",
    { revision: profile.revision, allowPartial: true },
    422,
  );
  profile = (
    await request(`${path}/exam-profile`, "PUT", { ...previous, revision: profile.revision })
  ).profile;
  pass("point total mismatch blocks generation");
  const cross = await fetch(new URL(`${path}/exam-profile`, base), {
    method: "PUT",
    headers: { cookie, origin: "https://foreign.invalid", "content-type": "application/json" },
    body: JSON.stringify(profile),
  });
  assert.equal(cross.status, 403);
  pass("cross-origin writes blocked");
  if (process.env.EXAM_BROWSER === "1") {
    const { chromium } = await import("@playwright/test");
    const browser = await chromium.launch();
    try {
      const ctx = await browser.newContext();
      await ctx.addCookies(
        [...jar.values()].map(({ name, value }) => ({ name, value, url: base.origin })),
      );
      const page = await ctx.newPage();
      page.setDefaultTimeout(30000);
      await page.goto(`${base.origin}/dashboard/study/${course}/exam`);
      await page.getByRole("button", { name: "상세 설정" }).click();
      await page.getByRole("dialog", { name: "상세 설정" }).waitFor();
      assert.equal(await page.locator("[data-exam-item]").count(), 9);
      await page.getByRole("button", { name: "닫기" }).click();
      await page.getByRole("button", { name: "연습 문제 준비하기" }).click();
      const practice = page.getByRole("dialog", { name: "연습 문제 준비" });
      await practice.waitFor();
      await page.getByText("준비된 범위", { exact: false }).first().waitFor();
      assert.equal(
        await page.getByRole("button", { name: "시험 대비 문제 만들기", exact: true }).isDisabled(),
        true,
      );
      await page.getByRole("checkbox", { name: "준비된 7문항·21점 범위만 연습하기" }).check();
      assert.equal(
        await page.getByRole("button", { name: "시험 대비 문제 만들기", exact: true }).isEnabled(),
        false,
      );
      for (const [name, width, height] of [
        ["mobile", 390, 844],
        ["tablet", 820, 1180],
        ["desktop", 1440, 1000],
      ]) {
        await page.setViewportSize({ width, height });
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
          `${name} overflow`,
        );
        if (process.env.EXAM_FIXTURE_DIR) {
          await page.getByRole("heading", { level: 1 }).scrollIntoViewIfNeeded();
          await page.screenshot({ path: `${process.env.EXAM_FIXTURE_DIR}/ui-${name}.png` });
          await page.screenshot({ path: `${process.env.EXAM_FIXTURE_DIR}/ui-${name}-bottom.png` });
        }
      }
      const { default: AxeBuilder } = await import("@axe-core/playwright");
      const a11y = await new AxeBuilder({ page }).include("[data-exam-editor]").analyze();
      assert.deepEqual(
        a11y.violations.map((v) => ({ id: v.id, impact: v.impact })),
        [],
        "exam editor accessibility",
      );
      await page.reload();
      await page.getByRole("button", { name: "상세 설정" }).click();
      await page.getByText("조건 직접 입력·수정", { exact: true }).click();
      await page.locator("#exam-default").waitFor();
      assert.equal(await page.locator("#exam-default").inputValue(), profile.defaultRequest);
      pass("browser: saved editor, missing-source gate, responsive layouts and reload");
    } finally {
      await browser.close();
    }
  }
  if (process.env.RUN_EXAM_AI === "1") {
    assert.ok(
      process.env.EXAM_FIXTURE_DIR,
      "real PDF fixture text directory is required for AI evaluation",
    );
    const preflight = await request(`${path}/exam-plan`, "POST", { revision: profile.revision });
    const started = await request(`${path}/exam-practice`, "POST", {
      reviewId: preflight.reviewId,
      revision: profile.revision,
      allowPartial: true,
    });
    pass("explicit partial exam creates a recoverable background job");
    const again = await request(`${path}/exam-practice`, "POST", {
      reviewId: preflight.reviewId,
      revision: profile.revision,
      allowPartial: true,
    });
    assert.equal(again.jobId, started.jobId);
    assert.equal(again.reused, true);
    pass(
      "duplicate requests reuse the identical saved blueprint without starting another generation",
    );
    let job;
    for (let i = 0; i < 220; i++) {
      const polled = await request(`/api/jobs/${started.jobId}`);
      job = polled.job;
      if (["done", "error", "cancelled"].includes(job.status)) break;
      await delay(2000);
    }
    const records = await admin
      .from("generations")
      .select("model_id,status,payload,cost_usd")
      .eq("owner_id", users[0]);
    await writeFile(
      `${process.env.EXAM_FIXTURE_DIR}/generation-records.json`,
      JSON.stringify(records.data, null, 2),
    );
    assert.equal(job.status, "done", job.errorMessage ?? "generation timed out");
    const quiz = await admin
      .from("quizzes")
      .select("questions,generation_id,title")
      .eq("owner_id", users[0])
      .eq("id", job.result.quizId)
      .single();
    if (quiz.error) throw quiz.error;
    assert.deepEqual(
      quiz.data.questions.map((q) => q.id),
      [1, 2, 3, 5, 6, 7, 9],
    );
    assert.equal(
      quiz.data.questions.reduce((n, q) => n + q.exam.points, 0),
      21,
    );
    assert.ok(
      quiz.data.questions.every(
        (q) => q.exam.sources.length && q.exam.focus.length && q.exam.checks.length,
      ),
    );
    const gen = await admin
      .from("generations")
      .select("payload")
      .eq("owner_id", users[0])
      .eq("id", quiz.data.generation_id)
      .single();
    assert.deepEqual(
      gen.data.payload.examReport.missing.map((m) => m.number),
      [4, 8],
    );
    await writeFile(
      `${process.env.EXAM_FIXTURE_DIR}/live-quiz.json`,
      JSON.stringify({ quiz: quiz.data, report: gen.data.payload.examReport }, null, 2),
    );
    const html = await fetch(`${base.origin}/dashboard/quiz/${job.result.quizId}`, {
      headers: { cookie },
    });
    assert.equal(html.status, 200);
    assert.ok((await html.text()).includes("21"));
    pass(
      "real six PDFs: 7 source-grounded, requirement-verified questions, 21/30 points and explicit missing slots",
    );
    let attemptId;
    for (const number of [2, 9]) {
      const q = quiz.data.questions.find((q) => q.id === number);
      const graded = await request(`/api/quiz/${job.result.quizId}/grade-one`, "POST", {
        answer: { questionId: number, response: q.answer },
        ...(attemptId ? { attemptId } : {}),
      });
      assert.equal(graded.result.questionId, number);
      assert.equal(graded.result.correct, true);
      attemptId = graded.attemptId;
    }
    pass(
      "one-sentence and paragraph answers grade and persist with the original nonconsecutive exam numbers",
    );
    if (process.env.EXAM_BROWSER === "1") {
      const { chromium } = await import("@playwright/test");
      const browser = await chromium.launch();
      try {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
        await ctx.addCookies(
          [...jar.values()].map(({ name, value }) => ({ name, value, url: base.origin })),
        );
        const page = await ctx.newPage();
        page.setDefaultTimeout(30000);
        await page.goto(`${base.origin}/dashboard/quiz/${job.result.quizId}`);
        await page.getByRole("heading", { name: "시험 대비 연습 · 21/30점 범위" }).waitFor();
        assert.ok((await page.getByText("안내문 1번", { exact: false }).count()) > 0);
        await page.getByText("깊이 공부할 내용과 답안 점검 기준 보기", { exact: true }).click();
        assert.ok(
          (await page.locator(`a[href$="/${quiz.data.questions[0].exam.sources[0].id}"]`).count()) >
            0,
        );
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
        );
        await page.screenshot({ path: `${process.env.EXAM_FIXTURE_DIR}/quiz-mobile.png` });
        pass(
          "generated quiz browser renders the partial scope, original points, source links and study guidance",
        );
      } finally {
        await browser.close();
      }
    }
    await request(
      `/api/materials/${materials[0].id}/quiz`,
      "POST",
      { extraMaterialIds: [alien] },
      400,
    );
    const normal = await request(`/api/materials/${materials[0].id}/quiz`, "POST", {
      count: 1,
      kinds: ["multiple-choice"],
    });
    const snapshot = await admin
      .from("jobs")
      .select("input_params")
      .eq("owner_id", users[0])
      .eq("id", normal.jobId)
      .single();
    assert.equal(snapshot.data.input_params.examInstruction, profile.defaultRequest);
    let normalJob;
    for (let i = 0; i < 150; i++) {
      normalJob = (await request(`/api/jobs/${normal.jobId}`)).job;
      if (["done", "error"].includes(normalJob.status)) break;
      await delay(2000);
    }
    assert.equal(normalJob.status, "done", normalJob.errorMessage ?? "normal quiz timed out");
    pass(
      "ordinary problem generation applies the saved course default and rejects foreign source materials",
    );
  }
  console.info(`${checks} exam API/browser/AI checks passed`);
} finally {
  for (const id of users) {
    const removed = await admin.auth.admin.deleteUser(id);
    if (removed.error) {
      console.error("Temporary account cleanup failed");
      process.exitCode = 1;
    }
  }
}
