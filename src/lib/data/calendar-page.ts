import "server-only";
import { htmlToText, isSchoolUrl, robotsAllows } from "@/lib/academic-calendar-submission";

const AGENT_NAME = "ArchCampusCalendarBot";
export const CALENDAR_USER_AGENT = `${AGENT_NAME}/1.0 (+https://archcampus.kr)`;
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const MAX_ROBOTS_BYTES = 500 * 1024;
const TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 5;

/** The message is written for the student. */
export class CalendarPageError extends Error {}

const UNREACHABLE = "학교 페이지를 열지 못했어요. 주소를 확인하거나 사진·PDF로 올려 주세요.";

async function readCapped(response: Response, limit: number): Promise<Uint8Array | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Follows redirects by hand so that every hop stays on the school's own domain. */
async function schoolFetch(
  start: URL,
  domain: string,
  signal: AbortSignal,
  beforeHop?: (url: URL) => Promise<void>,
): Promise<Response> {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (!isSchoolUrl(url, domain)) {
      throw new CalendarPageError("학교 홈페이지 주소(https)만 읽을 수 있어요.");
    }
    await beforeHop?.(url);
    const response = await fetch(url, {
      headers: { "User-Agent": CALENDAR_USER_AGENT },
      redirect: "manual",
      cache: "no-store",
      signal,
    });
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) return response;
    await response.body?.cancel();
    url = new URL(location, url);
  }
  throw new CalendarPageError(UNREACHABLE);
}

async function assertRobotsAllow(url: URL, domain: string, signal: AbortSignal) {
  const response = await schoolFetch(new URL("/robots.txt", url), domain, signal);
  const refused = new CalendarPageError(
    "학교 사이트가 자동 읽기를 허용하지 않아요. 사진·PDF로 올려 주세요.",
  );
  if ([401, 403].includes(response.status) || response.status >= 500) throw refused;
  if (!response.ok) return;
  const bytes = await readCapped(response, MAX_ROBOTS_BYTES);
  if (!bytes) throw refused;
  const robots = new TextDecoder().decode(bytes);
  if (!robotsAllows(robots, url.pathname + url.search, AGENT_NAME)) throw refused;
}

function decodeHtml(bytes: Uint8Array, contentType: string): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 4096));
  const charset = /charset\s*=\s*["']?([\w-]+)/i.exec(`${contentType} ${head}`)?.[1];
  try {
    return new TextDecoder(charset ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

export async function fetchCalendarPageText(url: URL, domain: string): Promise<string> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const response = await schoolFetch(url, domain, signal, (hop) =>
      assertRobotsAllow(hop, domain, signal),
    );
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || !/text\/|html/i.test(type)) {
      throw new CalendarPageError(
        /pdf/i.test(type) ? "PDF 주소예요. 파일을 내려받아 올려 주세요." : UNREACHABLE,
      );
    }
    const bytes = await readCapped(response, MAX_PAGE_BYTES);
    if (!bytes) throw new CalendarPageError("페이지가 너무 커요. 사진·PDF로 올려 주세요.");
    return htmlToText(decodeHtml(bytes, type));
  } catch (error) {
    if (error instanceof CalendarPageError) throw error;
    throw new CalendarPageError(UNREACHABLE);
  }
}
