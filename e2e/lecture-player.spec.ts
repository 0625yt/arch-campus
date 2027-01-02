import { expect, type Page, test } from "@playwright/test";

test.use({ serviceWorkers: "block" });

/** Puts a quiet 48-minute WAV where the app keeps recordings on this device. */
async function seedAudio(page: Page) {
  await page.evaluate(async () => {
    const rate = 3000;
    const samples = rate * 60 * 48;
    const view = new DataView(new ArrayBuffer(44 + samples));
    const text = (at: number, value: string) => {
      for (let i = 0; i < value.length; i += 1) view.setUint8(at + i, value.charCodeAt(i));
    };
    text(0, "RIFF");
    view.setUint32(4, 36 + samples, true);
    text(8, "WAVEfmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate, true);
    view.setUint16(32, 1, true);
    view.setUint16(34, 8, true);
    text(36, "data");
    view.setUint32(40, samples, true);
    new Uint8Array(view.buffer).fill(128, 44);
    const blob = new Blob([view.buffer], { type: "audio/wav" });
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open("arch-lectures");
      open.onupgradeneeded = () => open.result.createObjectStore("audio");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction("audio", "readwrite");
        tx.objectStore("audio").put(blob, "audio:preview-lecture");
        tx.oncomplete = () => {
          open.result.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
    });
  });
}

const position = async (page: Page) =>
  Number(await page.getByRole("slider", { name: "재생 위치" }).getAttribute("aria-valuenow"));

test("문장이나 시각을 누르면 그 위치로 옮겨 재생하고 지금 문장을 표시한다", async ({ page }) => {
  await page.goto("/dev/campus-preview?view=lecture");
  await expect(page.getByRole("button", { name: "10:12 받아쓰기 보기" })).toBeVisible();
  await seedAudio(page);
  await page.reload();
  await expect(page.getByRole("button", { name: "재생", exact: true })).toBeEnabled();

  await page.getByRole("button", { name: "10:12부터 듣기" }).click();
  await expect(page.getByRole("button", { name: "일시정지" })).toBeVisible();
  await expect.poll(() => position(page)).toBeGreaterThanOrEqual(612);
  expect(await position(page)).toBeLessThan(617);

  const tab = page.getByRole("tab", { name: /받아쓰기/ });
  if (await tab.isVisible()) await tab.click();
  const line = page.locator('li[data-index="20"] button');
  const scroller = page.locator("[data-dashboard-scroll]");
  await line.scrollIntoViewIfNeeded();
  const before = await scroller.evaluate((el) => el.scrollTop);
  await line.click();
  await expect(line).toHaveAttribute("aria-current", "true");
  await expect.poll(() => position(page)).toBeGreaterThanOrEqual(240);
  // Following playback moves only the list, never the page.
  await page.waitForTimeout(600);
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(before);
});

test("재생 막대를 끌면 놓은 자리로 간다", async ({ page }) => {
  await page.goto("/dev/campus-preview?view=lecture");
  await expect(page.getByRole("button", { name: "10:12 받아쓰기 보기" })).toBeVisible();
  await seedAudio(page);
  await page.reload();
  await expect(page.getByRole("button", { name: "재생", exact: true })).toBeEnabled();
  const bar = page.getByRole("slider", { name: "재생 위치" });
  const box = await bar.boundingBox();
  if (!box) throw new Error("no seek bar");
  await page.mouse.move(box.x + 5, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2, { steps: 8 });
  await expect.poll(() => position(page)).toBe(1440);
  await page.mouse.up();
  await expect.poll(() => position(page)).toBe(1440);
  await bar.press("ArrowRight");
  await expect.poll(() => position(page)).toBe(1445);
});

test("중요한 곳만 이어 들으면 한 곳이 끝난 뒤 다음 곳으로 넘어간다", async ({ page }) => {
  await page.goto("/dev/campus-preview?view=lecture");
  await expect(page.getByRole("button", { name: "10:12 받아쓰기 보기" })).toBeVisible();
  await seedAudio(page);
  // Sixteen times faster, so a stretch of about 24 seconds ends in two seconds.
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.playbackRate = 16;
      return play.call(this);
    };
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "재생", exact: true })).toBeEnabled();
  const card = page.getByRole("region", { name: "중요한 곳만 듣기" });
  await card.getByRole("button", { name: "중요한 곳만 이어 듣기" }).click();
  await expect.poll(() => position(page)).toBeGreaterThanOrEqual(312);
  await expect(card.locator('[aria-current="true"]')).toContainText("가득 찬 상태와 빈 상태");
  await expect(card.locator('[aria-current="true"]')).toContainText("앞쪽 칸이 비어도");
  expect(await position(page)).toBeGreaterThanOrEqual(864);
});

test("이 기기에 녹음이 없으면 시각을 눌렀을 때 받아쓰기의 그 문장을 보여준다", async ({ page }) => {
  await page.goto("/dev/campus-preview?view=lecture");
  await page.getByRole("button", { name: "10:12 받아쓰기 보기" }).click();
  const line = page.locator('li[data-index="51"] button');
  await expect(line).toHaveAttribute("aria-current", "true");
  await expect(line).toBeInViewport();
  await expect(page.getByText("녹음은 올린 기기에만 있어요")).toBeVisible();
  await expect(page.getByRole("button", { name: "녹음 파일 연결" })).toBeVisible();
});

test("듣다가 표시하면 중요한 곳에 들어가고 바로 취소할 수 있다", async ({ page }) => {
  const saved: number[] = [];
  await page.route("**/api/lectures/preview-lecture", (route) => {
    saved.push(route.request().postDataJSON().bookmarks.length);
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("/dev/campus-preview?view=lecture");
  await expect(page.getByRole("button", { name: "10:12 받아쓰기 보기" })).toBeVisible();
  await seedAudio(page);
  await page.reload();
  await expect(page.getByRole("button", { name: "재생", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "재생", exact: true }).click();
  await page.getByRole("button", { name: "여기 표시" }).click();
  await page.getByRole("button", { name: "표시 취소" }).click();
  await expect(page.getByRole("button", { name: "여기 표시" })).toBeVisible();
  await page.getByRole("button", { name: "아직 몰라요" }).click();
  await expect(page.getByRole("button", { name: "표시했어요" })).toBeDisabled();
  // Two marks to begin with: one more, back to two, then the question.
  expect(saved).toEqual([3, 2, 3]);
});

test("수업에서 나온 일정은 날짜를 확인한 뒤 캘린더에 들어간다", async ({ page }) => {
  let sent: Record<string, unknown> | null = null;
  await page.route("**/api/events", (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ json: { ok: true, event: {}, count: 1 } });
  });
  await page.goto("/dev/campus-preview?view=lecture");
  const notices = page.getByRole("region", { name: "수업에서 나온 일정" });
  // The second one has no date, so it cannot be saved until the student picks one.
  await notices.getByRole("button", { name: "캘린더에 넣기" }).nth(1).click();
  const save = notices.getByRole("button", { name: "넣기", exact: true });
  await expect(save).toBeDisabled();
  await notices.getByLabel("날짜가 맞나요?").fill("2027-01-08");
  await save.click();
  await expect(notices.getByRole("link", { name: "캘린더에서 보기" })).toBeVisible();
  expect(sent).toMatchObject({
    kind: "assignment",
    title: "원형 큐 구현 과제",
    starts_at: "2027-01-07T15:00:00.000Z",
    all_day: true,
  });
});

test("받아쓴 글을 붙여넣어 정리할 수 있다", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("arch:lecture-recording-consent:v1", "yes"));
  await page.goto("/dev/campus-preview?view=lectures");
  await page.getByRole("button", { name: "받아쓴 글 붙여넣기" }).click();
  await page
    .getByLabel("받아쓴 글", { exact: true })
    .fill("00:05 큐를 볼게요\n01:10 먼저 들어온 게");
  await page.getByRole("button", { name: "다음", exact: true }).click();
  await expect(page.getByText("받아쓴 글 2문장")).toBeVisible();
  await expect(page.getByRole("button", { name: "정리하기" })).toBeEnabled();
});

test("녹음을 올리는 동안 진행 상황을 보여주고 실패하면 다시 올릴 수 있다", async ({ page }) => {
  let puts = 0;
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let creates = 0;
  await page.route("**/api/lectures", (route) => {
    creates += 1;
    return route.fulfill({
      json: { ok: true, id: "lec-1", upload: { signedUrl: "/fake-upload" } },
    });
  });
  await page.route("**/fake-upload", async (route) => {
    puts += 1;
    if (puts === 1) {
      await held;
      return route.abort("connectionreset");
    }
    return route.fulfill({ status: 200, body: "{}" });
  });
  let starts = 0;
  await page.route("**/api/lectures/lec-1/process", (route) => {
    starts += 1;
    return starts === 1
      ? route.fulfill({ status: 429, json: { ok: false, error: "잠시 뒤에 다시 시도해 주세요." } })
      : route.fulfill({ json: { ok: true } });
  });
  // The lecture page itself needs a signed-in session; only the address matters here.
  await page.route(/\/lectures\/lec-1(\?|$)/, (route) =>
    route.fulfill({ contentType: "text/html", body: "lecture" }),
  );
  await page.addInitScript(() => localStorage.setItem("arch:lecture-recording-consent:v1", "yes"));
  await page.goto("/dev/campus-preview?view=lectures");

  const wav = Buffer.alloc(44 + 8000 * 10, 128);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + 80_000, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(80_000, 40);
  await page
    .locator('input[type="file"][accept^="audio"]')
    .setInputFiles({ name: "큐 강의.wav", mimeType: "audio/wav", buffer: wav });
  await page.getByRole("button", { name: "받아쓰고 정리하기" }).click();

  const card = page.getByRole("region", { name: "녹음 올리기 진행" });
  await expect(card.getByRole("list", { name: "녹음 정리 단계" })).toBeVisible();
  await expect(card.getByText(/%$/)).toBeVisible();
  release();
  await expect(card.getByRole("heading", { name: "녹음을 올리지 못했어요" })).toBeVisible();
  await card.getByRole("button", { name: "다시 올리기" }).click();
  // The audio is up but the notes did not start: the retry must not send the file again.
  await expect(card.getByRole("heading", { name: "정리를 시작하지 못했어요" })).toBeVisible();
  await expect(card.getByText("잠시 뒤에 다시 시도해 주세요.")).toBeVisible();
  await card.getByRole("button", { name: "다시 시도" }).click();
  await page.waitForURL("**/dashboard/study/preview-structures/lectures/lec-1");
  expect(creates).toBe(1);
  expect(puts).toBe(2);
  expect(starts).toBe(2);
});

test("녹음하면서 표시한 곳이 끝낸 뒤에도 남는다", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("arch:lecture-recording-consent:v1", "yes");
    // A steady tone in place of the microphone.
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new AudioContext();
      const tone = ctx.createOscillator();
      const out = ctx.createMediaStreamDestination();
      tone.connect(out);
      tone.start();
      Object.assign(window, { fakeMic: out.stream });
      return out.stream;
    };
  });
  await page.goto("/dev/campus-preview?view=lectures&step=record");
  await page.getByRole("button", { name: "녹음 시작" }).click();
  const stage = page.getByRole("region", { name: "녹음 중" });
  await expect(stage.getByText("00:01", { exact: true })).toBeVisible();
  await stage.getByRole("button", { name: "시험에 나와요" }).click();
  await stage.getByRole("textbox", { name: "지금 부분에 메모" }).fill("원형 큐 다시 보기");
  await stage.getByRole("button", { name: "남기기" }).click();
  await expect(stage.getByText(/모두 2개/)).toBeVisible();
  const width = page.viewportSize()?.width ?? 0;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    width,
  );
  // A call takes the microphone for a while: the review has to say so.
  const fire = (type: string) =>
    page.evaluate((name) => {
      const { fakeMic } = window as unknown as { fakeMic: MediaStream };
      fakeMic.getAudioTracks()[0].dispatchEvent(new Event(name));
    }, type);
  await fire("mute");
  await page.waitForTimeout(1500);
  await fire("unmute");
  // The microphone goes away for good: what was captured must survive with its length.
  await expect(stage.getByText(/^00:0[3-9]$/)).toBeVisible();
  await page.evaluate(() => {
    const { fakeMic } = window as unknown as { fakeMic: MediaStream };
    for (const track of fakeMic.getTracks()) track.stop();
  });
  await expect(page.getByText(/마이크 연결이 끊겨서/)).toBeVisible();
  await expect(page.getByText("녹음을 마쳤어요, 중요 표시 2개")).toBeVisible();
  await expect(page.getByText(/동안 마이크가 멈춰 있었어요/)).toBeVisible();
  await expect(page.getByLabel("방금 녹음 들어 보기")).toBeVisible();
});
