// Disposable account/API/browser check. RUN_COMPOSITION_AI=1 additionally generates the real 10+10 set.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { emptyExamProfile } from "../src/lib/course-exam.ts";
import { parseQuizComposition } from "../src/lib/quiz-composition.ts";
import { areNearDuplicateQuestions } from "../src/lib/validate-quiz.ts";

const base = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3012");
const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
let user,
  cookie = "",
  browser,
  checks = 0;
const jar = new Map();
const pass = (s) => {
  checks++;
  console.info(`PASS ${s}`);
};
async function request(path, method = "GET", body, status = 200) {
  const r = await fetch(new URL(path, base), {
    method,
    headers: { cookie, origin: base.origin, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(60000),
  });
  const b = await r.json();
  assert.equal(r.status, status, `${path}: ${JSON.stringify(b)}`);
  return b;
}
try {
  const email = `arch-composition-${randomUUID()}@example.invalid`,
    password = randomBytes(24).toString("base64url");
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw made.error;
  user = made.data.user.id;
  const seeded = await admin
    .from("profiles")
    .update({
      display_name: "구성 검증 사용자",
      university: "검증 대학",
      department: "검증 학과",
      year: 1,
    })
    .eq("id", user);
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
  const course = randomUUID();
  const madeCourse = await admin
    .from("courses")
    .insert({ id: course, owner_id: user, name: "유형별 구성 검증", category: "personal" });
  if (madeCourse.error) throw madeCourse.error;
  const materials = [];
  for (let i = 1; i <= 6; i++) {
    const doc = process.env.EXAM_FIXTURE_DIR
      ? JSON.parse(await readFile(`${process.env.EXAM_FIXTURE_DIR}/parsed-${i}.json`, "utf8"))
      : null;
    materials.push({
      id: randomUUID(),
      owner_id: user,
      course_id: course,
      type: "lecture",
      title: doc?.filename ?? `가상 자료 ${i}`,
      full_text:
        doc?.text ??
        "=== Page 1 ===\n문서 식별자는 각 원본을 구분하기 위해 기록한다. 장비 점검은 실습 시작 전과 종료 후에 수행한다. 관찰 기록은 사실과 의견을 구별하여 보존한다.",
      page_count: doc?.pageCount ?? 1,
      mime_type: "application/pdf",
    });
  }
  const stored = await admin.from("materials").insert(materials);
  if (stored.error) throw stored.error;
  const path = `/api/courses/${course}/exam-profile`;
  let profile = {
    ...emptyExamProfile(),
    questionComposition: parseQuizComposition("객관식 10문제 서술 10문제").value,
  };
  profile = (await request(path, "PUT", profile)).profile;
  assert.equal((await request(path)).profile.questionComposition.total, 20);
  pass("10+10 default persists as 20 questions");
  await request(
    path,
    "PUT",
    {
      ...profile,
      questionComposition: {
        mode: "percent",
        total: 20,
        values: { "multiple-choice": 50, "short-answer": 0, essay: 0 },
      },
    },
    400,
  );
  pass("incomplete percentage defaults cannot be saved");
  if (process.env.COMPOSITION_BROWSER === "1") {
    const { chromium } = await import("@playwright/test");
    browser = await chromium.launch();
    const ctx = await browser.newContext();
    await ctx.addCookies(
      [...jar.values()].map(({ name, value }) => ({ name, value, url: base.origin })),
    );
    const page = await ctx.newPage();
    page.setDefaultTimeout(30000);
    await page.goto(`${base.origin}/dashboard/study/${course}/exam`);
    await page.getByRole("button", { name: "상세 설정" }).click();
    await page.getByText("조건 직접 입력·수정", { exact: true }).click();
    await page.getByLabel("객관식 개수", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("객관식 개수", { exact: true }).inputValue(), "10");
    assert.equal(await page.getByLabel("서술형 개수", { exact: true }).inputValue(), "10");
    // Change and then save the user's exact freeform example through the browser.
    await page.getByLabel("객관식 개수", { exact: true }).fill("9");
    await page.getByLabel("구성 조건 입력", { exact: true }).fill("객관식 10문제 서술 10문제");
    await page.getByRole("button", { name: "입력한 구성 적용", exact: true }).click();
    assert.equal(await page.getByLabel("객관식 개수", { exact: true }).inputValue(), "10");
    await page
      .getByRole("status")
      .filter({ hasText: "총 20문제 · 객관식 10문제 · 서술형 10문제" })
      .waitFor();
    pass("browser interprets the freeform 10+10 example as twenty questions");
    await page.getByLabel("구성 조건 입력", { exact: true }).fill("객관식 50%");
    await page.getByRole("button", { name: "입력한 구성 적용", exact: true }).click();
    await page.getByText(/현재 50%/).waitFor();
    await page.getByLabel("총문제 수", { exact: true }).fill("20");
    await page.getByLabel("서술형 비율 (%)", { exact: true }).fill("50");
    await page.getByRole("button", { name: "닫기", exact: true }).click();
    await page.getByRole("button", { name: "설정 저장", exact: true }).click();
    await page.getByText("시험 설정을 저장했어요.", { exact: true }).waitFor();
    profile = (await request(path)).profile;
    assert.equal(profile.questionComposition.mode, "percent");
    pass("browser: partial 50% is blocked until the total and remaining type are chosen");
    for (const [name, width, height] of [
      ["mobile", 390, 844],
      ["tablet", 820, 1180],
      ["desktop", 1440, 1000],
    ]) {
      await page.setViewportSize({ width, height });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await page
        .getByRole("heading", { name: "문제 생성 기본 구성", exact: true })
        .scrollIntoViewIfNeeded();
      if (process.env.COMPOSITION_OUTPUT_DIR)
        await page.screenshot({
          path: `${process.env.COMPOSITION_OUTPUT_DIR}/defaults-${name}.png`,
        });
    }
    const { default: AxeBuilder } = await import("@axe-core/playwright");
    const a11y = await new AxeBuilder({ page }).include("[data-quiz-composition]").analyze();
    assert.deepEqual(
      a11y.violations.map((v) => v.id),
      [],
    );
    pass("composition fields pass mobile/tablet/desktop and accessibility checks");
    await page.goto(`${base.origin}/dashboard/quiz?material=${materials[0].id}`);
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "20문제 만들기", exact: true }).waitFor();
    assert.equal(await dialog.getByLabel("객관식 비율 (%)", { exact: true }).inputValue(), "50");
    assert.equal(await dialog.getByLabel("서술형 비율 (%)", { exact: true }).inputValue(), "50");
    await dialog.getByLabel("총문제 수", { exact: true }).fill("8");
    await dialog
      .getByRole("status")
      .filter({ hasText: "총 8문제 · 객관식 4문제 · 서술형 4문제" })
      .waitFor();
    assert.equal(
      await dialog.getByRole("button", { name: "8문제 만들기", exact: true }).isEnabled(),
      true,
    );
    pass(
      "next generation form initializes the saved 50/50 default and recalculates when total changes",
    );
    // Verify the browser submits the previewed exact composition without starting another paid job.
    let body;
    await page.route(`**/api/materials/${materials[0].id}/quiz`, async (route) => {
      body = route.request().postDataJSON();
      await route.fulfill({ status: 400, json: { ok: false, error: "구성 전달 검증 전용" } });
    });
    await dialog.getByRole("button", { name: "8문제 만들기", exact: true }).click();
    await dialog.getByText("구성 전달 검증 전용", { exact: true }).waitFor();
    assert.equal(body.count, 8);
    assert.equal(body.composition.total, 8);
    assert.equal(body.composition.values.essay, 50);
    pass("browser submits the displayed distribution rather than the old five-question default");
    await browser.close();
    browser = undefined;
  }
  if (process.env.RUN_COMPOSITION_AI === "1") {
    assert.ok(process.env.EXAM_FIXTURE_DIR, "provide parsed real documents for AI evaluation");
    // Restore exact-count mode to exercise the user example through the real server path.
    profile = (
      await request(path, "PUT", {
        ...profile,
        questionComposition: parseQuizComposition("객관식 10문제 서술 10문제").value,
      })
    ).profile;
    const target = `/api/materials/${materials[0].id}/quiz`,
      body = { extraMaterialIds: materials.slice(1).map((m) => m.id) };
    const started = await request(target, "POST", body);
    const again = await request(target, "POST", body);
    assert.equal(again.jobId, started.jobId);
    const snapshot = await admin
      .from("jobs")
      .select("input_params")
      .eq("owner_id", user)
      .eq("id", started.jobId)
      .single();
    if (snapshot.error) throw snapshot.error;
    assert.equal(snapshot.data.input_params.count, 20);
    assert.deepEqual(snapshot.data.input_params.kindCounts, {
      "multiple-choice": 10,
      "short-answer": 0,
      essay: 10,
    });
    pass("API resolves saved exact counts and reuses an identical running configuration");
    await request(
      target,
      "POST",
      {
        ...body,
        composition: {
          mode: "counts",
          total: 20,
          values: { "multiple-choice": 15, "short-answer": 0, essay: 5 },
        },
      },
      409,
    );
    pass("a different distribution cannot reuse the existing job");
    let job;
    for (let i = 0; i < 200; i++) {
      job = (await request(`/api/jobs/${started.jobId}`)).job;
      if (["done", "error", "cancelled"].includes(job.status)) break;
      await delay(2000);
    }
    if (process.env.COMPOSITION_OUTPUT_DIR) {
      const diagnostics = await admin
        .from("generations")
        .select("model_id,status,payload,error_message,input_tokens,output_tokens,cost_usd")
        .eq("owner_id", user);
      if (diagnostics.error) throw diagnostics.error;
      await writeFile(
        `${process.env.COMPOSITION_OUTPUT_DIR}/generation-diagnostics.json`,
        JSON.stringify({ job, generations: diagnostics.data }, null, 2),
      );
    }
    assert.equal(job.status, "done", job.errorMessage ?? "timed out");
    const quiz = await admin
      .from("quizzes")
      .select("questions,question_count")
      .eq("owner_id", user)
      .eq("id", job.result.quizId)
      .single();
    if (quiz.error) throw quiz.error;
    assert.equal(quiz.data.question_count, 20);
    assert.equal(quiz.data.questions.filter((q) => q.kind === "multiple-choice").length, 10);
    assert.equal(quiz.data.questions.filter((q) => q.kind === "essay").length, 10);
    assert.equal(quiz.data.questions.filter((q) => q.kind === "short-answer").length, 0);
    if (process.env.COMPOSITION_OUTPUT_DIR)
      await writeFile(
        `${process.env.COMPOSITION_OUTPUT_DIR}/live-quiz.json`,
        JSON.stringify(quiz.data, null, 2),
      );
    pass(
      "real supplied documents generate exactly 10 verified multiple-choice questions and 10 verified essays",
    );
    for (let i = 0; i < quiz.data.questions.length; i++)
      for (let j = i + 1; j < quiz.data.questions.length; j++)
        assert.equal(
          areNearDuplicateQuestions(quiz.data.questions[i], quiz.data.questions[j]),
          false,
          `duplicate question pair: ${i + 1}, ${j + 1}`,
        );
    pass("verified composition contains no detected near-duplicate questions");
  }
  console.info(`${checks} quiz composition checks passed`);
} finally {
  if (browser) await browser.close();
  if (user) {
    const deleted = await admin.auth.admin.deleteUser(user);
    if (deleted.error) {
      console.error("Temporary account cleanup failed");
      process.exitCode = 1;
    }
  }
}
