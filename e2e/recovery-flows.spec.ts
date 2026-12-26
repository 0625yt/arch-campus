import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

test("채팅이 답변을 표시하고 연결 오류 뒤에도 질문을 보낼 수 있다", async ({ page }) => {
  test.skip(
    Boolean(process.env.E2E_BASE_URL) && !process.env.E2E_STORAGE_STATE,
    "외부 환경은 로그인 세션 필요",
  );
  let requestCount = 0;
  await page.route("**/api/chat/free", async (route) => {
    requestCount += 1;
    const data = (part: object) => `data: ${JSON.stringify(part)}\n\n`;
    const body =
      requestCount === 2
        ? data({ type: "text-delta", delta: "여기까지 답변" }) +
          data({ type: "error", errorText: "연결을 확인하고 다시 질문해 주세요." })
        : data({ type: "start", messageId: "example" }) +
          data({ type: "text-delta", delta: "스택은 후입선출이에요 🎓" }) +
          "data: [DONE]\n\n";
    await route.fulfill({ status: 200, contentType: "text/event-stream", body });
  });
  await page.goto("/dashboard/chat?q=스택을 설명해줘");
  await expect(page.getByText("스택은 후입선출이에요 🎓", { exact: true })).toBeVisible();
  expect(requestCount).toBe(1);
  const input = page.getByRole("textbox", { name: "코치에게 질문하기" });
  await input.fill("큐도 설명해줘");
  await page.getByRole("button", { name: "전송", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "연결을 확인하고 다시 질문해 주세요." }),
  ).toBeVisible();
  await expect(page.getByText("여기까지 답변", { exact: true })).toBeVisible();
  await input.fill("다시 설명해줘");
  await page.getByRole("button", { name: "전송", exact: true }).click();
  await expect(page.getByText("스택은 후입선출이에요 🎓", { exact: true })).toHaveCount(2);
  expect(requestCount).toBe(3);
});

test("자료 선택 후 키보드를 열어도 업로드 버튼과 취소 버튼에 닿을 수 있다", async ({ page }) => {
  await page.goto("/dev/campus-preview?view=upload");
  const files = Array.from({ length: 6 }, (_, i) => ({
    name: `긴 이름의 강의자료 1주차 ${i + 1}.txt`,
    mimeType: "text/plain",
    buffer: Buffer.from("강의 자료"),
  }));
  const picker = page.locator('input[type="file"]');
  await picker.setInputFiles(files);
  const dialog = page.getByRole("dialog", { name: "자료 6개 올리기" });
  const upload = dialog.getByRole("button", { name: "6개 올리기" });
  const cancel = dialog.getByRole("button", { name: "취소" });
  await expect(dialog).toBeFocused();
  await expect(upload).toBeInViewport({ ratio: 1 });

  await dialog.getByRole("textbox", { name: /요약 요청/ }).fill("공식 중심으로 정리");
  const visibleBottom = await page.evaluate(() => {
    const viewport = window.visualViewport!;
    const height = Math.floor(window.innerHeight * 0.55);
    const top = 20;
    Object.defineProperty(viewport, "height", { value: height, configurable: true });
    Object.defineProperty(viewport, "offsetTop", { value: top, configurable: true });
    viewport.dispatchEvent(new Event("resize"));
    return top + height;
  });
  for (const button of [upload, cancel]) {
    await expect
      .poll(() => button.evaluate((element) => element.getBoundingClientRect().bottom))
      .toBeLessThanOrEqual(visibleBottom + 1);
  }
  await cancel.click();
  await expect(dialog).toBeHidden();
  await picker.setInputFiles(files);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: /요약 요청/ })).toHaveValue("");
});

test("파일 합치기 연결 실패 후 같은 파일을 다시 선택할 수 있다", async ({ page }) => {
  let uploads = 0;
  await page.route("**/api/materials/upload-url", async (route) => {
    uploads += 1;
    await route.fulfill({
      json: {
        ok: true,
        signedUrl: `http://localhost:3010/mock-storage/${uploads}`,
        storagePath: `test/${uploads}`,
        materialId: `preview-${uploads}`,
        token: "test",
      },
    });
  });
  await page.route("**/mock-storage/*", (route) => route.fulfill({ status: 200, body: "" }));
  await page.route("**/api/materials/finalize-merged", (route) => route.abort("failed"));
  await page.goto("/dev/campus-preview?view=upload");
  const files = [
    { name: "첫째.txt", mimeType: "text/plain", buffer: Buffer.from("첫 번째 강의 메모") },
    { name: "둘째.txt", mimeType: "text/plain", buffer: Buffer.from("두 번째 강의 메모") },
  ];
  await page.locator('input[type="file"]').setInputFiles(files);
  await page.getByRole("button", { name: /하나로 합치기/ }).click();
  await page.getByRole("button", { name: "2개 합치기", exact: true }).click();
  await expect(page.getByText("업로드 실패", { exact: true })).toBeVisible();
  await expect(page.locator("#upload-zone")).toHaveAttribute("aria-busy", "false");
  await expect(page.locator('input[type="file"]')).toBeEnabled();
  await page.locator('input[type="file"]').setInputFiles(files);
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("button", { name: "2개 올리기", exact: true })).toBeVisible();
});

test("요약 실패 화면에서 새 파일을 등록한 뒤 기존 자료를 정리한다", async ({ page }) => {
  const newMaterialId = "33333333-3333-4333-8333-333333333333";
  let finalizedBody: Record<string, unknown> | null = null;
  let oldMaterialDeleted = false;

  await page.route("**/api/materials/upload-url", async (route) => {
    await route.fulfill({
      json: {
        ok: true,
        signedUrl: "http://localhost:3010/mock-replace-storage",
        storagePath: `test/${newMaterialId}.pdf`,
        materialId: newMaterialId,
        token: "test",
      },
    });
  });
  await page.route("**/mock-replace-storage", (route) => route.fulfill({ status: 200, body: "" }));
  await page.route("**/api/materials/finalize", async (route) => {
    finalizedBody = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({ json: { ok: true, materialId: newMaterialId } });
  });
  await page.route("**/api/materials/11111111-1111-4111-8111-111111111111", async (route) => {
    oldMaterialDeleted = route.request().method() === "DELETE";
    await route.fulfill({ json: { ok: true } });
  });

  await page.goto("/dev/campus-preview?view=replace");
  await page.getByLabel("교체할 파일 선택").setInputFiles({
    name: "운영체제-수정본.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("replacement lecture material"),
  });
  await expect(page.getByText("운영체제-수정본.pdf", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "새 파일로 교체", exact: true }).click();

  // 교체의 제품 계약은 새 자료 확정과 기존 자료의 후순위 삭제다.
  // CI는 실제 Supabase 세션이 없어 보호된 상세 화면 navigation을 기다릴 수 없으므로
  // 네트워크 경계를 직접 확인한다. 로그인 왕복은 인증 E2E에서 별도로 검증한다.
  await expect.poll(() => finalizedBody).not.toBeNull();
  await expect.poll(() => oldMaterialDeleted).toBe(true);
  expect(finalizedBody).toMatchObject({
    materialId: newMaterialId,
    courseId: "22222222-2222-4222-8222-222222222222",
    title: "운영체제 4주차",
    type: "lecture",
  });
});

test("요약 실패 교체 칸은 지원하지 않는 파일을 즉시 안내한다", async ({ page }) => {
  await page.goto("/dev/campus-preview?view=replace");
  await page.getByLabel("교체할 파일 선택").setInputFiles({
    name: "강의자료.hwp",
    mimeType: "application/x-hwp",
    buffer: Buffer.from("unsupported"),
  });
  await expect(page.getByText(/PDF, DOCX, PPTX, XLSX, TXT/)).toBeVisible();
  await expect(page.getByRole("button", { name: "새 파일로 교체" })).toBeDisabled();
});

test("일부 등록 실패 후 파일 선택 없이 실패 건만 같은 자료 ID로 다시 등록한다", async ({
  page,
}) => {
  const uploads: string[] = [];
  const finalize: string[] = [];
  await page.route("**/api/materials/upload-url", async (route) => {
    const filename = route.request().postDataJSON().filename as string;
    uploads.push(filename);
    await route.fulfill({
      json: {
        ok: true,
        signedUrl: new URL(`/test-storage/${filename}`, page.url()).href,
        storagePath: `fixture/${filename}`,
        materialId: filename,
        token: "fixture",
      },
    });
  });
  await page.route("**/test-storage/*", (route) => route.fulfill({ status: 200, body: "" }));
  await page.route("**/api/materials/finalize", async (route) => {
    const materialId = route.request().postDataJSON().materialId as string;
    const alreadyTried = finalize.includes(materialId);
    finalize.push(materialId);
    if (materialId === "second.txt" && !alreadyTried) {
      return route.fulfill({
        status: 422,
        json: { ok: false, error: "등록을 완료하지 못했어요." },
      });
    }
    return route.fulfill({ json: { ok: true, materialId } });
  });

  await page.goto("/dev/campus-preview?view=upload");
  const chooser = page.locator('input[type="file"]');
  await expect(chooser).toBeEnabled();
  await chooser.setInputFiles(
    ["first.txt", "second.txt"].map((name) => ({
      name,
      mimeType: "text/plain",
      buffer: Buffer.from("강의 노트"),
    })),
  );
  await page.getByRole("button", { name: "2개 올리기" }).click();
  const retry = page.getByRole("button", { name: "실패한 파일 1개 다시 올리기" });
  await retry.click();
  await expect(page.getByText("자료 2개 올렸어요", { exact: true })).toBeVisible();
  await expect(retry).toHaveCount(0);
  expect(uploads).toEqual(["first.txt", "second.txt"]);
  expect(finalize).toEqual(["first.txt", "second.txt", "second.txt"]);
});

test("자료 추가 링크가 브라우저 바깥이 아닌 자료 목록 안에서 스크롤한다", async ({ page }) => {
  await page.goto("/dev/campus-preview?view=upload");
  const input = page.locator("#upload-zone input[type=file]");
  await expect(input).toBeAttached();
  // A node added before React takes over the page would be thrown away again.
  await expect
    .poll(() => input.evaluate((node) => Object.keys(node).some((k) => k.startsWith("__react"))))
    .toBe(true);
  await page.evaluate(() => {
    const main = document.querySelector("main")!;
    main.style.cssText = "height:100dvh;overflow:auto";
    const anchor = document.createElement("a");
    anchor.href = "#upload-zone";
    anchor.textContent = "업로드 위치로 이동";
    anchor.style.display = "block";
    anchor.style.height = "140vh";
    main.prepend(anchor);
  });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight))
    .toBe(0);
  await page.getByRole("link", { name: "업로드 위치로 이동" }).click();
  await expect(page.locator("#upload-zone")).toBeInViewport();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);

  await input.setInputFiles({
    name: "시험범위.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("합성 자료"),
  });
  const dialog = page.getByRole("dialog", { name: "자료 올리기" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "취소" }).click();
  await expect(page.locator("#upload-zone")).toBeInViewport();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test("첫 업로드에서 전체 요약이 기본이고 선택한 핵심 요약이 합본 요청까지 전달된다", async ({
  page,
}) => {
  await page.route("**/api/materials/upload-url", async (route) => {
    const { filename } = route.request().postDataJSON();
    await route.fulfill({
      json: {
        ok: true,
        signedUrl: new URL(`/test-storage/${filename}`, page.url()).href,
        storagePath: `fixture/${filename}`,
        materialId: filename,
        token: "fixture",
      },
    });
  });
  await page.route("**/test-storage/*", (route) => route.fulfill({ status: 200, body: "" }));
  await page.route("**/api/materials/finalize*", (route) =>
    route.fulfill({ json: { ok: true, materialId: "fixture", mergedCount: 2 } }),
  );

  await page.goto("/dev/campus-preview?view=upload");
  const file = (name: string) => ({
    name,
    mimeType: "text/plain",
    buffer: Buffer.from("합성 강의 노트"),
  });
  const chooser = page.locator('input[type="file"]');
  const dialog = page.getByRole("dialog");
  const full = dialog.getByRole("checkbox", { name: "전체 요약" });
  const core = dialog.getByRole("checkbox", { name: "핵심 요약" });

  await chooser.setInputFiles(file("first.txt"));
  await expect(full).toBeChecked();
  await expect(core).not.toBeChecked();
  await dialog.getByText("핵심 요약", { exact: true }).click();
  await expect(core).toBeChecked();
  await expect(full).toBeChecked();
  await dialog.getByText("전체 요약", { exact: true }).click();
  await expect(full).not.toBeChecked();
  const single = page.waitForRequest("**/api/materials/finalize");
  await dialog.getByRole("button", { name: "올리기", exact: true }).click();
  expect((await single).postDataJSON().summaryScope).toBe("core");
  await expect(chooser).toBeEnabled();

  await chooser.setInputFiles([file("second.txt"), file("third.txt")]);
  await expect(full).toBeChecked();
  await expect(core).not.toBeChecked();
  await dialog.getByText("핵심 요약", { exact: true }).click();
  await expect(core).toBeChecked();
  await dialog.getByRole("button", { name: /하나로 합치기/ }).click();
  const merged = page.waitForRequest("**/api/materials/finalize-merged");
  await dialog.getByRole("button", { name: "2개 합치기", exact: true }).click();
  expect((await merged).postDataJSON().summaryScope).toBe("both");
});
