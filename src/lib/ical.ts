import { kstTimeLabel } from "./kst";

export interface IcalEvent {
  id: string;
  title: string;
  notes: string | null;
  startsAt: string;
  endsAt: string | null;
  allDay: boolean;
  location: string | null;
  recurrenceRule: string | null;
  reminderMinutes: number | null;
  updatedAt?: string;
}

export function createIcalendar(events: IcalEvent[], generatedAt = new Date()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//arch campus//Semester Calendar//KO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:arch 캠퍼스",
  ];
  for (const event of events) {
    lines.push("BEGIN:VEVENT", `UID:${event.id}@arch-campus.vercel.app`);
    const stamp = event.updatedAt ? new Date(event.updatedAt) : generatedAt;
    lines.push(`DTSTAMP:${utcDateTime(stamp)}`);
    if (event.updatedAt) lines.push(`LAST-MODIFIED:${utcDateTime(stamp)}`);
    if (event.allDay) {
      const start = kstDate(event.startsAt);
      const last = event.endsAt ? kstDate(event.endsAt) : start;
      const end =
        event.endsAt && last > start && kstTimeLabel(event.endsAt) === "00:00"
          ? last
          : addDays(last, 1);
      lines.push(`DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${end}`);
    } else {
      lines.push(`DTSTART:${utcDateTime(new Date(event.startsAt))}`);
      if (event.endsAt) lines.push(`DTEND:${utcDateTime(new Date(event.endsAt))}`);
    }
    lines.push(`SUMMARY:${escapeIcalText(event.title)}`);
    if (event.notes) lines.push(`DESCRIPTION:${escapeIcalText(event.notes)}`);
    if (event.location) lines.push(`LOCATION:${escapeIcalText(event.location)}`);
    if (event.recurrenceRule && /^[A-Z0-9=;,+-]+$/.test(event.recurrenceRule)) {
      lines.push(`RRULE:${event.recurrenceRule}`);
    }
    if (event.reminderMinutes !== null) {
      lines.push(
        "BEGIN:VALARM",
        `TRIGGER:-PT${Math.max(0, event.reminderMinutes)}M`,
        "ACTION:DISPLAY",
        `DESCRIPTION:${escapeIcalText(event.title)} 알림`,
        "END:VALARM",
      );
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}

export function escapeIcalText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function utcDateTime(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function kstDate(value: string): string {
  const date = new Date(new Date(value).getTime() + 9 * 60 * 60 * 1000);
  return `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`;
}

function addDays(dateKey: string, amount: number): string {
  const year = Number(dateKey.slice(0, 4));
  const month = Number(dateKey.slice(4, 6));
  const day = Number(dateKey.slice(6, 8));
  const date = new Date(Date.UTC(year, month - 1, day + amount));
  return `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`;
}

function foldLine(line: string): string {
  const parts: string[] = [];
  let part = "";
  let bytes = 0;
  for (const character of line) {
    const width = Buffer.byteLength(character);
    if (bytes + width > 75) {
      parts.push(part);
      part = " ";
      bytes = 1;
    }
    part += character;
    bytes += width;
  }
  parts.push(part);
  return parts.join("\r\n");
}
