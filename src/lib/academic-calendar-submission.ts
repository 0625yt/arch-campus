import { z } from "zod";
import { addDaysToDateKey, dateKeyToDayNumber, kstParts } from "@/lib/kst";

export const MIN_SUBMISSION_EVENTS = 5;
const MAX_SUBMISSION_EVENTS = 400;
const MAX_EVENT_SPAN_DAYS = 200;
/** Vercel rejects request bodies over 4.5MB, so the file limit stays below it. */
export const MAX_CALENDAR_FILE_BYTES = 4 * 1024 * 1024;

export interface CalendarSubmissionEvent {
  start: string;
  end: string;
  title: string;
}

/**
 * The year students are asked to fill in: the KST calendar year. In January and February that
 * is the academic year about to start, which schools have already published.
 */
export function submissionAcademicYear(now = new Date()): number {
  return kstParts(now).year;
}

const Answer = z.object({
  stated_year: z.coerce.number().int().catch(0),
  events: z.array(z.unknown()).max(1000),
});

const DateKey = z.iso.date();
const Event = z.object({ start: DateKey, end: DateKey, title: z.string() });

/** Line breaks stay, so a number ending one row cannot glue onto the date that starts the next. */
const squash = (value: string) => value.replace(/[^\S\n]+/g, "");

/** Whether the page text carries this date, in one of the usual Korean spellings. */
function writtenIn(window: string, month: number, day: number): boolean {
  const m = `(?:0?${month})`;
  const d = `(?:0?${day})`;
  return new RegExp(`(?<!\\d)${m}(?:[./-]|월)${d}(?!\\d)`).test(window);
}

/** "3.2~6": the end of a range inside one month is often only a day number. */
function rangeEndIn(window: string, day: number): boolean {
  return new RegExp(`[~～〜–-](?:\\([^)]{1,3}\\))?0?${day}(?!\\d|월|[./]\\d)`).test(window);
}

/** Title, start and end must be printed close together, so dates cannot be borrowed from another row. */
function nearInText(flat: string, event: CalendarSubmissionEvent, reach = 120): boolean {
  const title = squash(event.title);
  const [, startMonth, startDay] = event.start.split("-").map(Number);
  const [, endMonth, endDay] = event.end.split("-").map(Number);
  for (let at = flat.indexOf(title); at >= 0; at = flat.indexOf(title, at + 1)) {
    const window = flat.slice(Math.max(0, at - reach), at + title.length + reach);
    if (!writtenIn(window, startMonth, startDay)) continue;
    if (writtenIn(window, endMonth, endDay)) return true;
    if (startMonth === endMonth && rangeEndIn(window, endDay)) return true;
  }
  return false;
}

export function statesYear(text: string, year: number): boolean {
  return new RegExp(`${year}\\s*(학년도|년)`).test(text);
}

/**
 * Keeps only events that fit the school year and, when the source is text, are written on it.
 * `sourceText` is null for images and PDFs, where only the model has read the content.
 */
export function validateCalendarAnswer(
  modelText: string,
  year: number,
  sourceText: string | null,
): CalendarSubmissionEvent[] {
  let answer: z.infer<typeof Answer>;
  try {
    const cleaned = modelText
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```\s*$/, "");
    answer = Answer.parse(JSON.parse(cleaned));
  } catch {
    return [];
  }
  if (sourceText === null) {
    if (answer.stated_year !== 0 && answer.stated_year !== year) return [];
  } else if (answer.stated_year !== year || !statesYear(sourceText, year)) return [];

  const first = `${year}-03-01`;
  const last = addDaysToDateKey(`${year + 1}-03-01`, -1);
  const flat = sourceText === null ? null : squash(sourceText);
  const kept = new Map<string, CalendarSubmissionEvent>();
  for (const raw of answer.events) {
    const parsed = Event.safeParse(raw);
    if (!parsed.success) continue;
    const event = { ...parsed.data, title: parsed.data.title.replace(/\s+/g, " ").trim() };
    const span = dateKeyToDayNumber(event.end) - dateKeyToDayNumber(event.start);
    if (!event.title || event.title.length > 180) continue;
    if (event.start < first || event.start > last || span < 0 || span > MAX_EVENT_SPAN_DAYS)
      continue;
    if (flat !== null && !nearInText(flat, event)) continue;
    kept.set(`${event.start}|${event.end}|${event.title}`, event);
  }
  // A fixed order lets identical submissions compare equal.
  return [...kept.keys()]
    .sort()
    .slice(0, MAX_SUBMISSION_EVENTS)
    .map((key) => kept.get(key) as CalendarSubmissionEvent);
}

const KOREAN_SECOND_LEVEL = new Set(["ac", "co", "or", "go", "re", "ne", "hs", "ms", "es", "kg"]);

/** "https://www.cms.hansung.ac.kr/x" → "hansung.ac.kr". Null when the homepage is unusable. */
export function schoolDomain(homepage: string | null | undefined): string | null {
  const value = homepage?.trim();
  if (!value) return null;
  let host: string;
  try {
    host = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname;
  } catch {
    return null;
  }
  const labels = host.toLowerCase().replace(/\.$/, "").split(".");
  if (labels.length < 2 || /^\d+$/.test(labels.at(-1) as string)) return null;
  const size = labels.at(-1) === "kr" && KOREAN_SECOND_LEVEL.has(labels.at(-2) as string) ? 3 : 2;
  return labels.length < size ? null : labels.slice(-size).join(".");
}

/** An https address on the school's own domain, on the default port and without credentials. */
export function isSchoolUrl(url: URL, domain: string): boolean {
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  return (
    url.protocol === "https:" &&
    !url.port &&
    !url.username &&
    !url.password &&
    (host === domain || host.endsWith(`.${domain}`))
  );
}

/** RFC 9309: the most specific matching rule wins, and Allow wins a tie. */
export function robotsAllows(robots: string, path: string, agent: string): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; pattern: string }[] }[] = [];
  let group: (typeof groups)[number] | null = null;
  for (const line of robots.split(/\r?\n/)) {
    const match = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(line);
    if (!match) continue;
    const key = match[1].toLowerCase();
    const value = match[2].trim();
    if (key === "user-agent") {
      if (!group || group.rules.length > 0) {
        group = { agents: [], rules: [] };
        groups.push(group);
      }
      group.agents.push(value.toLowerCase());
    } else if (group && value) {
      group.rules.push({ allow: key === "allow", pattern: value.slice(0, 500) });
    }
  }
  const name = agent.toLowerCase();
  const named = groups.filter((item) => item.agents.includes(name));
  const rules = (named.length ? named : groups.filter((item) => item.agents.includes("*"))).flatMap(
    (item) => item.rules,
  );
  let best: { allow: boolean; length: number } | null = null;
  for (const rule of rules) {
    if (!matchesRobotsPattern(rule.pattern, path)) continue;
    const length = rule.pattern.length;
    if (!best || length > best.length || (length === best.length && rule.allow)) {
      best = { allow: rule.allow, length };
    }
  }
  return best?.allow ?? true;
}

/** `*` matches anything and a final `$` anchors. Scans without a regex so hostile rules stay cheap. */
function matchesRobotsPattern(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const parts = (anchored ? pattern.slice(0, -1) : pattern).split("*");
  if (!path.startsWith(parts[0])) return false;
  let at = parts[0].length;
  for (let i = 1; i < parts.length; i += 1) {
    if (anchored && i === parts.length - 1) {
      return path.length - parts[i].length >= at && path.endsWith(parts[i]);
    }
    const found = path.indexOf(parts[i], at);
    if (found < 0) return false;
    at = found + parts[i].length;
  }
  return !anchored || at === path.length;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  middot: "·",
};

export function htmlToText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|nav|svg)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\/?(?:br|p|div|tr|li|dt|dd|h[1-6]|table|ul|ol|section|caption)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
      if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? whole;
      const code = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    })
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n[\s]*/g, "\n")
    .trim();
}
