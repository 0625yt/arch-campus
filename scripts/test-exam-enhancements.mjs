// Opt-in real API/browser/AI checks. Every run owns disposable accounts and records.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { ExamItem, emptyExamProfile } from "../src/lib/course-exam.ts";
import { applyInstructionProposal } from "../src/lib/exam-instructions.ts";

const base = new URL(process.env.E2E_BASE_URL ?? "http://localhost:3012");
const out = process.env.ENHANCEMENT_OUTPUT_DIR ?? ".tmp/exam-v2/live";
await mkdir(out, { recursive: true });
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
async function request(path, method = "GET", body, status = 200, attempt = 0) {
  const multipart = body instanceof FormData;
  const r = await fetch(new URL(path, base), {
    method,
    headers: {
      cookie,
      origin: base.origin,
      ...(!multipart ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: multipart ? body : JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(180000),
  });
  const b = await r.json();
  if (path.endsWith("/exam-plan") && r.ok)
    await writeFile(`${out}/last-preflight.json`, JSON.stringify(b, null, 2));
  if (r.status === 429 && status !== 429 && attempt < 3) {
    const seconds = Math.max(
      1,
      Math.min(65, Number(b.retryAfterSec ?? r.headers.get("retry-after") ?? 15)),
    );
    console.info(`WAIT normal request limit: ${seconds}s`);
    await delay((seconds + 1) * 1000);
    return request(path, method, body, status, attempt + 1);
  }
  if (r.status !== status && user) {
    const diagnostic = await admin
      .from("generations")
      .select("model_id,status,payload,error_message,cost_usd")
      .eq("owner_id", user);
    await writeFile(
      `${out}/failure.json`,
      JSON.stringify({ path, response: b, generations: diagnostic.data }, null, 2),
    );
  }
  assert.equal(r.status, status, `${path}: ${JSON.stringify(b)}`);
  return b;
}
async function save(course, examId, profile) {
  return (
    await request(
      `/api/courses/${course}/exam-profile${examId ? `?examId=${examId}` : ""}`,
      "PUT",
      profile,
    )
  ).profile;
}
async function run(course, examId, profile, reviewId, extra = {}) {
  const started = await request(`/api/courses/${course}/exam-practice`, "POST", {
    examId,
    revision: profile.revision,
    reviewId,
    ...extra,
  });
  let job;
  for (let n = 0; n < 210; n++) {
    job = (await request(`/api/jobs/${started.jobId}`)).job;
    if (["done", "error", "cancelled"].includes(job.status)) break;
    await delay(2000);
  }
  const diagnostics = await admin
    .from("generations")
    .select("model_id,status,payload,error_message,cost_usd")
    .eq("owner_id", user);
  if (diagnostics.error) throw diagnostics.error;
  await writeFile(
    `${out}/diagnostics.json`,
    JSON.stringify({ job, generations: diagnostics.data }, null, 2),
  );
  assert.equal(job.status, "done", job.errorMessage ?? "generation timed out");
  const quiz = await admin
    .from("quizzes")
    .select("id,questions,question_count")
    .eq("owner_id", user)
    .eq("id", job.result.quizId)
    .single();
  if (quiz.error) throw quiz.error;
  return quiz.data;
}
try {
  const email = `arch-exam-v2-${randomUUID()}@example.invalid`,
    password = randomBytes(24).toString("base64url");
  const made = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (made.error) throw made.error;
  user = made.data.user.id;
  const seeded = await admin
    .from("profiles")
    .update({
      display_name: "고도화 검증",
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
  const courses = { math: randomUUID(), code: randomUUID(), writing: randomUUID() };
  const c = await admin.from("courses").insert(
    Object.entries(courses).map(([name, id]) => ({
      id,
      owner_id: user,
      name: `고도화 검증 ${name}`,
      category: "personal",
    })),
  );
  if (c.error) throw c.error;
  const mathText =
    "=== Page 1 ===\n이 페이지는 시험 범위에서 제외한다. 범위 밖 예제 값은 999이다.\n=== Page 2 ===\n산술평균은 모든 관측값의 합을 관측값의 수로 나눈 값이다. 세 값 2, 4, 6의 합은 12이고 자료 수는 3이다. 산술평균은 (2+4+6)/3=4이다. 값을 같은 비중으로 모두 반영하는 계산이다.";
  const codeText =
    "=== Page 1 ===\n이 페이지의 디자인 설명은 시험 범위에서 제외한다.\n=== Page 2 ===\nJavaScript에서 const values = [2, 4, 6]; const doubled = values.map(value => value * 2); 를 실행하면 doubled는 [4, 8, 12]가 된다. JSON.stringify(doubled)의 결과는 문자열 '[4,8,12]'이다. map은 원소마다 콜백을 적용한 결과를 담는 새 배열을 반환하며 원래 배열 values는 [2, 4, 6]으로 유지된다.";
  const math = {
    id: randomUUID(),
    owner_id: user,
    course_id: courses.math,
    title: "강의 최종.pdf",
    type: "lecture",
    full_text: mathText,
    page_count: 2,
    mime_type: "application/pdf",
  };
  const code = {
    ...math,
    id: randomUUID(),
    course_id: courses.code,
    title: "배열 변환.pdf",
    full_text: codeText,
  };
  let writing;
  if (process.env.EXAM_FIXTURE_DIR) {
    for (let i = 1; i <= 6; i++) {
      const doc = JSON.parse(
        await readFile(`${process.env.EXAM_FIXTURE_DIR}/parsed-${i}.json`, "utf8"),
      );
      if (doc.filename.normalize("NFC").startsWith("3.1."))
        writing = {
          ...math,
          id: randomUUID(),
          course_id: courses.writing,
          title: doc.filename,
          full_text: doc.text,
          page_count: doc.pageCount,
        };
    }
  }
  const materials = [math, code, ...(writing ? [writing] : [])];
  const m = await admin.from("materials").insert(materials);
  if (m.error) throw m.error;
  const defaults = {
    ...emptyExamProfile(),
    defaultRequest: "자료 근거를 보존하고 단위를 확인해주세요.",
    questionComposition: {
      mode: "counts",
      total: 5,
      values: { "multiple-choice": 5, "short-answer": 0, essay: 0 },
    },
  };
  await save(courses.math, null, defaults);
  const mid = (
    await request(`/api/courses/${courses.math}/exam-sets`, "POST", { name: "수학 중간고사" })
  ).examId;
  const final = (
    await request(`/api/courses/${courses.math}/exam-sets`, "POST", { name: "수학 기말고사" })
  ).examId;
  const mathItem = ExamItem.parse({
    number: 1,
    label: "자료의 값 2, 4, 6의 산술평균을 계산하여 숫자로 답하기",
    points: 2,
    answerFormat: "short",
    sourceRequirement: "4주차 1. 산술평균",
    materialIds: [math.id],
    sourceRanges: [{ materialId: math.id, fromPage: 2, toPage: 2 }],
    cognitiveLevel: "apply",
    topic: "산술평균",
  });
  let mp = (await request(`/api/courses/${courses.math}/exam-profile?examId=${mid}`)).profile;
  mp = await save(courses.math, mid, {
    ...mp,
    examRequest:
      "자료의 수치 2,4,6을 바꾸지 말고 그 산술평균만 물어보세요. 다른 값을 만들지 마세요.",
    totalPoints: 2,
    items: [mathItem],
    materialTags: [{ materialId: math.id, week: 4, unit: "1. 산술평균", version: "검증본" }],
    examComposition: {
      mode: "counts",
      total: 2,
      values: { "multiple-choice": 0, "short-answer": 2, essay: 0 },
    },
  });
  assert.equal(
    (await request(`/api/courses/${courses.math}/exam-profile?examId=${final}`)).profile.items
      .length,
    0,
  );
  assert.equal(
    (await request(`/api/courses/${courses.math}/exam-profile`)).profile.questionComposition.total,
    5,
  );
  pass("midterm, final and course defaults persist separately");
  await request(`/api/courses/${courses.code}/exam-profile?examId=${mid}`, "GET", undefined, 404);
  await request(
    `/api/courses/${courses.math}/exam-profile?examId=${mid}`,
    "PUT",
    { ...mp, revision: 1 },
    409,
  );
  await request(
    `/api/courses/${courses.math}/exam-practice`,
    "POST",
    { examId: mid, revision: mp.revision },
    422,
  );
  pass("cross-course settings, stale revisions and unconfirmed generation are blocked");
  const { chromium } = await import("@playwright/test");
  browser = await chromium.launch();
  const ctx = await browser.newContext();
  await ctx.addCookies(
    [...jar.values()].map(({ name, value }) => ({ name, value, url: base.origin })),
  );
  const page = await ctx.newPage();
  page.setDefaultTimeout(30000);
  await page.goto(`${base.origin}/dashboard/study/${courses.math}/exam?examId=${mid}`);
  await page.getByRole("button", { name: "상세 설정" }).click();
  await page.getByText("시험 관리", { exact: true }).click();
  await page.getByLabel("현재 시험 이름", { exact: true }).waitFor();
  assert.equal(
    await page.getByLabel("현재 시험 이름", { exact: true }).inputValue(),
    "수학 중간고사",
  );
  assert.equal(await page.locator("#exam-default").isDisabled(), true);
  for (const [name, width, height] of [
    ["mobile", 390, 844],
    ["tablet", 820, 1180],
    ["desktop", 1440, 1000],
  ]) {
    await page.setViewportSize({ width, height });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({ path: `${out}/editor-${name}.png`, fullPage: true });
  }
  const { default: AxeBuilder } = await import("@axe-core/playwright");
  const a11y = await new AxeBuilder({ page }).include("[data-exam-editor]").analyze();
  assert.deepEqual(
    a11y.violations.map((v) => ({ id: v.id, impact: v.impact })),
    [],
  );
  pass("named exam editor loads with responsive layouts and accessibility checks");
  if (process.env.RUN_ENHANCEMENT_AI === "1") {
    if (process.env.ENHANCEMENT_CASE !== "writing") {
      const ambiguous = await request(`/api/courses/${courses.math}/exam-instructions`, "POST", {
        text: "시험은 총 20문제입니다. 객관식 50%입니다. 나머지 유형과 배점은 추후 공지합니다.",
      });
      assert.ok(ambiguous.warnings.length > 0 || ambiguous.proposal.unresolved.length > 0);
      assert.ok(
        !ambiguous.proposal.composition || ambiguous.proposal.composition.values.essay === 0,
      );
      pass("real notice analysis leaves the unspecified remaining ratio unresolved");
      const pre = await request(`/api/courses/${courses.math}/exam-plan`, "POST", {
        examId: mid,
        revision: mp.revision,
      });
      assert.equal(pre.report.rows[0].status, "supported");
      const changed = await admin
        .from("materials")
        .update({ full_text: `${mathText}\n수정됨` })
        .eq("id", math.id)
        .eq("owner_id", user);
      if (changed.error) throw changed.error;
      await request(
        `/api/courses/${courses.math}/exam-practice`,
        "POST",
        { examId: mid, revision: mp.revision, reviewId: pre.reviewId },
        409,
      );
      const restored = await admin
        .from("materials")
        .update({ full_text: mathText })
        .eq("id", math.id)
        .eq("owner_id", user);
      if (restored.error) throw restored.error;
      pass("page-scoped source preflight is grounded and invalidated by source changes");
      const settings = page.getByRole("dialog", { name: "상세 설정" });
      if (await settings.isVisible()) await settings.getByRole("button", { name: "닫기" }).click();
      await page.getByRole("button", { name: "연습 문제 준비하기" }).click();
      await page.getByRole("button", { name: "저장한 조건과 자료 범위 검토", exact: true }).click();
      await page.locator("[data-exam-preflight]").waitFor();
      await page
        .getByRole("checkbox", {
          name: "시험 조건·페이지 범위·검토 결과를 확인했습니다.",
          exact: true,
        })
        .check();
      assert.equal(
        await page.getByRole("button", { name: "시험 대비 문제 만들기", exact: true }).isEnabled(),
        true,
      );
      pass("browser requires and accepts explicit source-review confirmation");
      const mq = await run(courses.math, mid, mp, pre.reviewId);
      assert.equal(mq.questions.length, 1);
      assert.deepEqual(
        mq.questions[0].answer
          .split("|")[0]
          .match(/[+-]?\d+(?:\.\d+)?/g)
          ?.map(Number),
        [4],
      );
      assert.ok(mq.questions[0].exam.arithmeticChecks?.length > 0);
      assert.equal(mq.questions[0].evidencePage, 2);
      pass(
        "real mathematics generation preserves the page scope and passes deterministic arithmetic checks",
      );
      const cached = await run(courses.math, mid, mp, pre.reviewId);
      assert.deepEqual(cached.questions, mq.questions);
      const aggregate = await admin
        .from("generations")
        .select("payload")
        .eq("owner_id", user)
        .contains("payload", { quizId: cached.id })
        .single();
      if (aggregate.error) throw aggregate.error;
      assert.equal(aggregate.data.payload.cacheHits, 1);
      pass("verified-slot retry reuses the same valid question without another generation");
      let cp = {
        ...emptyExamProfile(),
        examName: "프로그래밍 중간고사",
        totalPoints: 3,
        examRequest: "자료의 map 코드에 있는 숫자를 바꾸지 말고 doubled의 배열 결과를 물어보세요.",
        items: [
          ExamItem.parse({
            number: 1,
            label: "values=[2,4,6]에 map(value=>value*2)을 적용한 doubled 배열 결과를 쓰기",
            points: 3,
            answerFormat: "short",
            sourceRequirement: "배열 변환",
            materialIds: [code.id],
            sourceRanges: [{ materialId: code.id, fromPage: 2, toPage: 2 }],
            cognitiveLevel: "apply",
            topic: "배열 실행 추적",
          }),
        ],
      };
      cp = await save(courses.code, null, cp);
      const codeReview = await request(`/api/courses/${courses.code}/exam-plan`, "POST", {
        revision: cp.revision,
      });
      assert.equal(codeReview.report.rows[0].status, "supported");
      const cq = await run(courses.code, null, cp, codeReview.reviewId);
      assert.deepEqual(cq.questions[0].answer.split("|")[0].match(/\d+/g)?.map(Number), [4, 8, 12]);
      pass("real programming generation matches the controlled map-output reference");
      await writeFile(
        `${out}/numeric-quizzes.json`,
        JSON.stringify({ math: mq, code: cq }, null, 2),
      );
    }
    if (writing) {
      const notice =
        "이번 시험은 총 5점이며 30분입니다. 3주차 자료를 바탕으로 AI시대에 인간의 사고와 표현이 중요한 이유를 예를 들어 한 문단으로 설명하는 문제 하나를 출제합니다(5점). 이유 설명은 3점, 구체적인 예시는 2점입니다.";
      const noticePage = await ctx.newPage();
      await noticePage.setViewportSize({ width: 1000, height: 700 });
      await noticePage.setContent(
        `<html lang="ko"><body style="font:24px sans-serif;line-height:1.8;padding:32px"><p>${notice}</p></body></html>`,
      );
      const png = await noticePage.locator("body").screenshot();
      await noticePage.close();
      const upload = new FormData();
      upload.append("file", new File([png], "시험안내.png", { type: "image/png" }));
      const natural = await request(
        `/api/courses/${courses.writing}/exam-instructions`,
        "POST",
        upload,
      );
      await writeFile(`${out}/notice-analysis.json`, JSON.stringify(natural, null, 2));
      assert.equal(natural.proposal.totalPoints, 5);
      assert.equal(natural.proposal.items.length, 1);
      assert.equal(natural.proposal.items[0].answerFormat, "paragraph");
      pass("real image notice extraction preserves the total and one-paragraph requirement");
      await page.goto(`${base.origin}/dashboard/study/${courses.writing}/exam`);
      const editNotice = page.getByRole("button", { name: /^(공지 수정|공지 입력)$/ });
      const composer = page.locator("#exam-instructions");
      await composer.or(editNotice).waitFor();
      if (await editNotice.isVisible()) await editNotice.click();
      await composer.fill(natural.text);
      await page.route(`**/api/courses/${courses.writing}/exam-instructions`, (route) =>
        route.fulfill({ status: 200, json: natural }),
      );
      await page.getByRole("button", { name: "공지 분석하기", exact: true }).click();
      const interpreted = page.getByRole("form", { name: "시험 설정 초안", exact: true });
      const draftApplied = page
        .getByRole("region", { name: "시험 설정값" })
        .getByRole("button", { name: "설정 저장", exact: true });
      await interpreted.or(draftApplied).waitFor();
      if (await interpreted.isVisible()) {
        await interpreted.getByText("세부 항목 수정", { exact: true }).click();
        await interpreted.locator("summary").filter({ hasText: /^1번/ }).click();
        await interpreted.getByLabel("배점", { exact: true }).fill("5");
        await interpreted.getByLabel("범위", { exact: true }).fill("3주차");
        await interpreted
          .getByRole("combobox", { name: "답안 형식", exact: true })
          .selectOption("paragraph");
        await interpreted.getByRole("button", { name: "확인된 내용 반영", exact: true }).click();
      }
      await page.getByRole("button", { name: "설정 저장", exact: true }).click();
      await page.getByText("시험 설정을 저장했어요.", { exact: true }).waitFor();
      await page.unroute(`**/api/courses/${courses.writing}/exam-instructions`);
      pass("browser saves an editable real-model notice proposal after confirmation");
      let wp = {
        ...(await request(`/api/courses/${courses.writing}/exam-profile`)).profile,
        ...applyInstructionProposal(natural.proposal, [
          { id: writing.id, title: writing.title, readable: true },
        ]),
        examName: "사고와 표현 중간고사",
        professorInstructions: natural.text,
      };
      wp.items[0] = ExamItem.parse({
        ...wp.items[0],
        materialIds: [writing.id],
        sourceRanges: [{ materialId: writing.id, fromPage: 2, toPage: 4 }],
        cognitiveLevel: "apply",
        scenario:
          "AI가 작성한 글을 원문의 주장과 근거가 맞는지 검토하지 않고 그대로 제출하려는 학생이 있다.",
        rubricOrigin: "teacher",
        rubric: [
          { id: randomUUID(), label: "중요한 이유를 원리와 연결해 설명", points: 3 },
          { id: randomUUID(), label: "구체적인 AI 활용 사례 제시", points: 2 },
        ],
      });
      wp = await save(courses.writing, null, wp);
      const wr = await request(`/api/courses/${courses.writing}/exam-plan`, "POST", {
        revision: wp.revision,
      });
      assert.equal(wr.report.rows[0].status, "supported");
      const wq = await run(courses.writing, null, wp, wr.reviewId);
      const graded = await request(`/api/quiz/${wq.id}/grade-one`, "POST", {
        answer: {
          questionId: 1,
          response:
            "인간의 사고와 표현은 주어진 정보를 비판적으로 검토하고 의미를 발견하며 다른 사람과 소통하는 데 필요하다.",
        },
      });
      await writeFile(
        `${out}/writing-grade.json`,
        JSON.stringify({ quiz: wq, grade: graded }, null, 2),
      );
      assert.equal(graded.result.rubricFeedback?.status, "reviewed");
      assert.equal(graded.result.rubricFeedback.criteria.length, 2);
      assert.ok(graded.result.rubricFeedback.earned < 5);
      assert.equal(graded.result.rubricFeedback.criteria.find((c) => c.maximum === 2).earned, 0);
      pass("real writing practice gives criterion-level feedback and detects a missing example");
      await page.goto(`${base.origin}/dashboard/quiz/${wq.id}/result/${graded.attemptId}`);
      await page.getByRole("heading", { name: "평가 기준별 연습 피드백", exact: true }).waitFor();
      const progress = await request(`/api/courses/${courses.writing}/exam-progress`);
      assert.equal(progress.skills[0].answered, 1);
      assert.equal(progress.skills[0].wrong, 1);
      assert.ok(progress.skills[0].missingCriteria.length > 0);
      pass("criterion feedback survives reload and feeds assessment-skill weaknesses");
      await page.goto(`${base.origin}/dashboard/study/${courses.writing}/exam`);
      await page.route(`**/api/courses/${courses.writing}/exam-plan`, (route) =>
        route.fulfill({ status: 200, json: wr }),
      );
      await page.getByRole("button", { name: "연습 문제 준비하기" }).click();
      await page.getByRole("button", { name: "저장한 조건과 자료 범위 검토", exact: true }).click();
      await page.getByText("교수님 평가 항목별 연습 기록", { exact: true }).click();
      await page
        .getByRole("button", { name: "약한 평가 항목을 골라 새 문제로 연습", exact: true })
        .click();
      assert.equal(
        await page
          .getByRole("checkbox", {
            name: "이전에 통과한 문항을 재사용하지 않고 새로운 문제 만들기",
            exact: true,
          })
          .isChecked(),
        true,
      );
      pass(
        "browser selects weak assessment slots for fresh practice without automatically starting a paid job",
      );

      await writeFile(
        `${out}/writing-quiz.json`,
        JSON.stringify({ quiz: wq, grade: graded, progress }, null, 2),
      );
    }
  }
  console.info(`${checks} enhancement checks passed`);
} finally {
  if (browser) await browser.close();
  if (user) {
    const r = await admin.auth.admin.deleteUser(user);
    if (r.error) {
      console.error("Temporary user cleanup failed");
      process.exitCode = 1;
    }
  }
}
