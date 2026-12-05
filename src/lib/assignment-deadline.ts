import { kstDateKey, kstDateKeyToIso, kstParts } from "@/lib/kst";

const deadlineCue = /마감|제출\s*(?:일시|기한|일자|날짜)|까지|due\b|deadline/iu;

export function findAssignmentDeadline(verified: string[], raw: string, now = new Date()) {
  const lines = [...verified, ...raw.split("\n")].filter((line) => deadlineCue.test(line));
  const withoutDuplicates = [...new Set(lines.map((line) => line.trim()).filter(Boolean))];
  if (!withoutDuplicates.length) return null;

  const today = kstDateKey(now);
  const { year, weekday } = kstParts(now);
  function readDate(line: string) {
    const explicit = line.match(
      /(?:(20\d{2})\s*(?:[.\-/]|년)\s*)?(\d{1,2})\s*(?:월\s*|[.\-/]\s*)(\d{1,2})(?:\s*일)?(?!\d)/u,
    );
    if (explicit) {
      const [, yr, month, day] = explicit;
      const date = `${yr ?? year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
      const iso = kstDateKeyToIso(date);
      return kstDateKey(iso) === date ? date : "";
    }
    const relative = line.match(/(오늘|내일|모레)|([월화수목금토일])요일/u);
    if (!relative || /지난|다다음/u.test(line)) return "";
    const days = relative[1]
      ? ["오늘", "내일", "모레"].indexOf(relative[1])
      : line.includes("다음")
        ? 7 - ((weekday + 6) % 7) + "월화수목금토일".indexOf(relative[2])
        : ("일월화수목금토".indexOf(relative[2]) - weekday + 7) % 7;
    return kstDateKey(now.getTime() + days * 86_400_000);
  }

  const candidates = withoutDuplicates.map((source) => {
    let date = "";
    try {
      date = readDate(source);
    } catch {
      /* Invalid date requires manual entry. */
    }
    const match = source.match(
      /(?:(오전|오후)\s*)?(\d{1,2})(?:\s*:\s*(\d{2})\b|\s*시(?:\s*(\d{1,2})\s*분)?)/u,
    );
    let time = "";
    if (match) {
      const [, period, hours, colon, minutes] = match;
      const hour = Number(hours);
      const minute = Number(colon ?? minutes ?? 0);
      if (minute < 60 && hour < 24 && (!period || (hour >= 1 && hour <= 12))) {
        const hour24 = period ? (hour % 12) + (period === "오후" ? 12 : 0) : hour;
        time = `${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
      }
    }
    return { date, time, source };
  });
  const dated = candidates.filter(({ date }) => date);
  const distinctDates = new Set(dated.map(({ date }) => date));
  const times = new Set(dated.map(({ time }) => time).filter(Boolean));
  if (distinctDates.size !== 1 || times.size > 1)
    return { date: "", time: "", source: (dated[0] ?? candidates[0]).source.slice(0, 520) };
  const candidate = dated.find(({ time }) => time) ?? dated[0];
  return {
    ...candidate,
    date: candidate.date < today ? "" : candidate.date,
    source: candidate.source.slice(0, 520),
  };
}
