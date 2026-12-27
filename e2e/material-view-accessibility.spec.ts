import { expect, test } from "@playwright/test";

test("자료 분할 핸들은 키보드로 조절되고 같은 페이지도 다시 점프한다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dev/landing-material-preview");

  const separator = page.getByRole("separator", { name: "PDF와 요약 너비 조절" });
  if ((page.viewportSize()?.width ?? 0) < 768) {
    await expect(separator).toBeHidden();
    return;
  }

  // iPad portrait opens on the summary; the split is one tap away.
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await expect(separator).toBeHidden();
    await expect(page.locator("#arch-pdf-wrap")).toBeHidden();
    await page.getByRole("tab", { name: "절반씩 보기" }).click();
  }
  await expect(separator).toBeVisible();
  await expect(separator).toHaveAttribute("aria-orientation", "vertical");
  await expect(separator).toHaveAttribute("aria-valuemin", "20");
  await expect(separator).toHaveAttribute("aria-valuemax", "80");
  await expect(separator).toHaveAttribute("aria-valuenow", "50");
  await expect(separator).toHaveAttribute("tabindex", "0");

  await separator.focus();
  await expect(separator).toBeFocused();
  await separator.press("End");
  await expect(separator).toHaveAttribute("aria-valuenow", "80");
  await separator.press("ArrowRight");
  await expect(separator).toHaveAttribute("aria-valuenow", "80");
  await separator.press("Home");
  await expect(separator).toHaveAttribute("aria-valuenow", "20");
  await separator.press("ArrowLeft");
  await expect(separator).toHaveAttribute("aria-valuenow", "20");
  await separator.press("ArrowRight");
  await expect(separator).toHaveAttribute("aria-valuenow", "25");
  await expect(separator).toHaveAttribute("aria-valuetext", "PDF 25%, 요약 75%");

  // 긴 태블릿 화면에서도 PDF가 실제로 스크롤되도록 원문 영역을 넓힌다.
  await separator.press("End");
  await expect(separator).toHaveAttribute("aria-valuenow", "80");

  const pdfScrollContainer = page.locator("#arch-pdf-wrap > div").first();
  await expect(page.locator("#arch-pdf-wrap canvas").first()).toBeVisible();
  await expect
    .poll(() =>
      pdfScrollContainer.evaluate((element) => element.scrollHeight > element.clientHeight + 100),
    )
    .toBe(true);
  const pageTwoChip = page.getByRole("button", { name: "2쪽", exact: true }).first();

  await pageTwoChip.click();
  await expect
    .poll(() => pdfScrollContainer.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(100);

  await pdfScrollContainer.evaluate((element) => {
    element.scrollTop = 0;
  });
  await expect.poll(() => pdfScrollContainer.evaluate((element) => element.scrollTop)).toBe(0);

  // 같은 p.2를 다시 요청해도 page 값만 비교하지 않고 PDF 위치를 복원해야 한다.
  await pageTwoChip.click();
  await expect
    .poll(() => pdfScrollContainer.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(100);
});

test("아이패드 세로는 요약으로 열리고 쪽 표시로 PDF를 잠깐 본다", async ({ page }) => {
  test.skip(page.viewportSize()?.width !== 834, "아이패드 세로만");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dev/landing-material-preview");

  const pdf = page.locator("#arch-pdf-wrap");
  const summaryTab = page.getByRole("tab", { name: "요약만 보기" });
  await expect(summaryTab).toHaveAttribute("aria-selected", "true");
  await expect(pdf).toBeHidden();

  await page.getByRole("button", { name: "6쪽", exact: true }).first().click();
  await expect(pdf).toBeVisible();
  expect((await pdf.boundingBox())?.width).toBeGreaterThan(600);
  await expect(summaryTab).toBeInViewport();
  await summaryTab.click();
  await expect(pdf).toBeHidden();

  // A quick look at a page is not remembered; a choice in the switch is.
  await page.getByRole("button", { name: "6쪽", exact: true }).first().click();
  await page.reload();
  await expect(summaryTab).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "PDF만 보기" }).click();
  await page.reload();
  await expect(pdf).toBeVisible();
});

test("핵심 요약으로 전환하고 같은 요약을 PDF로 저장한다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dev/landing-material-preview");

  const full = page.getByRole("button", { name: "전체 요약", exact: true });
  const core = page.getByRole("button", { name: "핵심 요약", exact: true });
  const summary = page.locator("article[data-summary-view]");
  await expect(full).toHaveAttribute("aria-pressed", "true");
  await expect(summary.getByText(/교차 연습은 당장은/)).toBeVisible();
  if ((page.viewportSize()?.width ?? 0) >= 768) {
    const separator = page.getByRole("separator", { name: "PDF와 요약 너비 조절" });
    await page.getByRole("tab", { name: "절반씩 보기" }).click();
    await separator.press("ArrowRight");
    await expect(separator).toHaveAttribute("aria-valuenow", "55");
    await page.getByRole("tab", { name: "PDF만 보기" }).click();
    await expect(core).toBeHidden();
    await page.getByRole("tab", { name: "절반씩 보기" }).click();
    await expect(core).toBeVisible();
    await expect(separator).toHaveAttribute("aria-valuenow", "50");
    const [pdf, right] = await Promise.all([
      page.locator("#arch-pdf-wrap").boundingBox(),
      page.locator("#arch-summary-wrap").boundingBox(),
    ]);
    expect(Math.abs((pdf?.width ?? 0) - (right?.width ?? 0))).toBeLessThan(2);
  } else {
    await expect(page.getByRole("link", { name: "PDF 원문 열기" })).toBeVisible();
  }

  await core.click();
  await expect(core).toHaveAttribute("aria-pressed", "true");
  await expect(summary.getByText(/교차 연습은 어떤 상황에/)).toBeVisible();
  await expect(summary.getByText(/교차 연습은 당장은/)).toHaveCount(0);
  await expect(summary.getByText(/작업 기억은 용량이 작아/)).toBeVisible();
  await expect(summary.getByRole("button", { name: "7쪽", exact: true })).toBeVisible();

  await page.evaluate(() => {
    window.print = () => {};
  });
  await page.getByRole("button", { name: "요약을 PDF로 저장" }).click();
  await expect(page.locator("[data-summary-print-copy]")).toHaveAttribute(
    "data-summary-view",
    "core",
  );
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await full.click();
  await expect(summary.getByText(/교차 연습은 당장은/)).toBeVisible();
});

test("요약에서 맨 아래로 이동하면 문제 영역에 초점이 가고 버튼이 숨는다", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dev/landing-material-preview");

  const jump = page.getByRole("button", { name: "맨 아래로" });
  const practice = page.getByRole("region", { name: "자료에서 만든 문제와 추가 생성 예시" });
  await expect(jump).toBeInViewport();
  await expect(practice).not.toBeInViewport();

  await jump.focus();
  await jump.press("Enter");

  await expect(practice).toBeFocused();
  await expect(practice).toBeInViewport();
  const remainingScroll = await page.evaluate(() => {
    const scroller = document.documentElement;
    return scroller.scrollHeight - scroller.scrollTop - window.innerHeight;
  });
  expect(remainingScroll).toBeLessThanOrEqual(1);
  await expect(jump).toBeHidden();

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await expect(jump).toBeInViewport();
});

test.describe("휴대폰 폭", () => {
  // The preview's mock desktop header overflows at 390px; without isMobile the layout viewport
  // stays at the phone width, which is what the real dashboard (no overflow) gives.
  test.use({ viewport: { width: 390, height: 844 }, isMobile: false, hasTouch: true });

  test("휴대폰 자료 화면의 질문 바와 채팅은 애니메이션 뒤에도 화면에 붙어 있다", async ({
    page,
  }) => {
    await page.goto("/dev/landing-material-preview");

    // The real page wraps MaterialView in `fade-up`; its finished animation keeps a transform.
    await page.evaluate(async () => {
      const section = document.getElementById("arch-summary-wrap")?.closest("section");
      if (!section) throw new Error("MaterialView section not found");
      section.classList.add("fade-up");
      await Promise.all(section.getAnimations().map((animation) => animation.finished));
    });

    const bar = page.locator("[data-material-phone-bar]");
    await page.evaluate(() => window.scrollTo({ top: 900, behavior: "instant" }));
    const viewportHeight = await page.evaluate(() => window.innerHeight);
    const tabBarTop = viewportHeight - 80;
    const barBox = await bar.boundingBox();
    expect(barBox).not.toBeNull();
    // Stays in view, just above where the tab bar sits, after scrolling.
    expect(barBox!.y).toBeGreaterThan(tabBarTop - 120);
    expect(barBox!.y + barBox!.height).toBeLessThanOrEqual(tabBarTop + 1);

    // The jump buttons sit above the bar instead of on top of it.
    const jump = page.getByRole("button", { name: /맨 (위|아래)로/ }).first();
    const jumpBox = await jump.boundingBox();
    expect(jumpBox!.y + jumpBox!.height).toBeLessThanOrEqual(barBox!.y + 1);

    await bar.getByRole("button", { name: "질문하기" }).click();
    const chat = page.getByRole("complementary", { name: "자료 챗" });
    await expect(chat).toBeVisible();
    const chatBox = await chat.boundingBox();
    expect(Math.round(chatBox!.y)).toBe(0);
    expect(chatBox!.height).toBeLessThanOrEqual(viewportHeight + 1);
    await expect(bar).toHaveCount(0);
  });
});

test.describe("자료 채팅 목록", () => {
  test.use({ viewport: { width: 1280, height: 720 }, isMobile: false, hasTouch: false });

  test("대화 목록을 한 번 못 불러와도 창을 다시 열면 다시 불러온다", async ({ page }) => {
    // Fail until the test flips this; dev StrictMode may fetch the list twice per open.
    let failing = true;
    let callsAfterRecovery = 0;
    await page.route("**/api/chat/threads?materialId=*", async (route) => {
      if (failing) {
        await route.fulfill({ status: 500, json: { ok: false, error: "잠시 문제가 있어요" } });
        return;
      }
      callsAfterRecovery += 1;
      await route.fulfill({
        json: {
          ok: true,
          threads: [
            {
              id: "thread-1",
              title: "간격 효과 질문",
              last_message_at: "2026-12-09T10:00:00Z",
              created_at: "2026-12-09T09:00:00Z",
            },
          ],
        },
      });
    });
    await page.route("**/api/chat/threads/thread-1/messages", async (route) => {
      await route.fulfill({
        json: {
          ok: true,
          messages: [
            {
              id: "m1",
              role: "assistant",
              content: "간격 효과는 나눠서 복습할 때 오래 남는다는 뜻이에요.",
              citations: [],
              created_at: "2026-12-09T10:00:00Z",
            },
          ],
        },
      });
    });

    await page.goto("/dev/landing-material-preview");
    const open = page.getByRole("button", { name: "이 자료 같이 보기" });
    const chat = page.getByRole("complementary", { name: "자료 챗" });

    await open.click();
    await expect(chat.getByText("잠시 문제가 있어요")).toBeVisible();
    failing = false;
    await chat.getByRole("button", { name: "닫기" }).click();
    await expect(chat).toHaveCount(0);

    await open.click();
    await expect(
      chat.getByText("간격 효과는 나눠서 복습할 때 오래 남는다는 뜻이에요."),
    ).toBeVisible();
    await expect(chat.getByText("잠시 문제가 있어요")).toHaveCount(0);
    expect(callsAfterRecovery).toBeGreaterThan(0);
  });

  test("목록을 못 불러온 뒤 시작한 대화는 다시 열어도 바뀌지 않는다", async ({ page }) => {
    let failing = true;
    let historyCalls = 0;
    await page.route("**/api/chat/threads?materialId=*", async (route) => {
      if (failing) {
        await route.fulfill({ status: 500, json: { ok: false, error: "잠시 문제가 있어요" } });
        return;
      }
      await route.fulfill({
        json: {
          ok: true,
          threads: [
            {
              id: "thread-old",
              title: "예전 대화",
              last_message_at: "2026-12-08T10:00:00Z",
              created_at: "2026-12-08T09:00:00Z",
            },
          ],
        },
      });
    });
    await page.route("**/api/chat/threads", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      await route.fulfill({ json: { ok: true, threadId: "thread-new", title: "새 질문" } });
    });
    await page.route("**/api/chat/threads/thread-new/messages", async (route) => {
      const data = (part: object) => `data: ${JSON.stringify(part)}\n\n`;
      await route.fulfill({
        status: 200,
        contentType: "text/event-stream",
        body:
          data({ type: "start", messageId: "a1" }) +
          data({ type: "text-delta", delta: "인출 연습은 떠올려 보는 연습이에요." }) +
          "data: [DONE]\n\n",
      });
    });
    await page.route("**/api/chat/threads/thread-old/messages", async (route) => {
      historyCalls += 1;
      await route.fulfill({
        json: {
          ok: true,
          messages: [
            {
              id: "old-1",
              role: "assistant",
              content: "예전 대화의 답이에요.",
              citations: [],
              created_at: "2026-12-08T10:00:00Z",
            },
          ],
        },
      });
    });

    await page.goto("/dev/landing-material-preview");
    const open = page.getByRole("button", { name: "이 자료 같이 보기" });
    const chat = page.getByRole("complementary", { name: "자료 챗" });

    await open.click();
    await expect(chat.getByText("잠시 문제가 있어요")).toBeVisible();
    await chat.getByPlaceholder("이 자료에 대해 물어보기…").fill("인출 연습이 뭐야?");
    await chat.getByRole("button", { name: "전송" }).click();
    await expect(chat.getByText("인출 연습은 떠올려 보는 연습이에요.")).toBeVisible();

    failing = false;
    await chat.getByRole("button", { name: "닫기" }).click();
    await open.click();
    await expect(chat.getByText("대화 2개")).toBeVisible();
    await expect(chat.getByText("인출 연습은 떠올려 보는 연습이에요.")).toBeVisible();
    await expect(chat.getByText("예전 대화의 답이에요.")).toHaveCount(0);
    expect(historyCalls).toBe(0);
  });
});
