"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import plain from "@/components/plain.module.css";
import form from "@/components/tool-form.module.css";
import {
  type CalendarSubmissionEvent,
  MAX_CALENDAR_FILE_BYTES,
} from "@/lib/academic-calendar-submission";

const MAX_IMAGE_EDGE = 2400;

/** Phone photos easily pass the upload limit, so large images are shrunk before sending. */
async function shrinkImage(file: File): Promise<File> {
  if (file.size <= MAX_CALENDAR_FILE_BYTES || !file.type.startsWith("image/")) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob ? new File([blob], "calendar.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export function AcademicCalendarSubmit({
  school,
  year,
  events,
  onSubmitted,
}: {
  school: string;
  year: number;
  events: CalendarSubmissionEvent[];
  onSubmitted: () => void;
}) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [urlOpen, setUrlOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState<CalendarSubmissionEvent[] | null>(null);
  const shown = submitted ?? events;

  async function send(body: FormData) {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/universities/calendar-submissions", {
        method: "POST",
        body,
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        setError(result?.error ?? "일정을 읽지 못했어요. 잠시 후 다시 시도해 주세요.");
        return;
      }
      setSubmitted(result.events);
      setUrlOpen(false);
      onSubmitted();
      router.refresh();
    } catch {
      setError("연결이 끊겼어요. 다시 시도해 주세요.");
    } finally {
      setPending(false);
    }
  }

  async function sendFile(file: File) {
    const small = await shrinkImage(file);
    if (small.size > MAX_CALENDAR_FILE_BYTES) {
      setError("파일은 4MB까지 올릴 수 있어요.");
      return;
    }
    const body = new FormData();
    body.set("file", small);
    await send(body);
  }

  return (
    <section
      aria-label={`${year} 학사일정 올리기`}
      className="mt-3 rounded-[20px] bg-group px-4 py-3"
    >
      <p className="break-keep text-[15px] font-semibold text-fg">
        {shown.length
          ? `${school} ${year} 학사일정 ${shown.length}개, 확인 전`
          : `${school} ${year} 학사일정이 아직 없어요`}
      </p>
      <p className="mt-0.5 break-keep text-[13px] leading-[19px] text-fg-muted">
        {shown.length
          ? "지금은 나에게만 보여요. 확인한 뒤 같은 학교 학생에게도 보여요."
          : "학교 공식 일정을 보내 주면 바로 내 캘린더에 보여요."}
      </p>
      {shown.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer content-center text-[14px] font-semibold text-[var(--color-accent)]">
            보낸 일정 보기
          </summary>
          <ul className="max-h-64 overflow-y-auto text-[13px] leading-[20px] text-fg">
            {shown.map((event) => (
              <li key={`${event.start}|${event.end}|${event.title}`} className="break-words py-0.5">
                <span className="tabular-nums text-fg-muted">
                  {event.start}
                  {event.end !== event.start && ` ~ ${event.end}`}
                </span>{" "}
                {event.title}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="mt-1 flex flex-wrap gap-x-4">
        <button
          type="button"
          disabled={pending}
          aria-expanded={urlOpen}
          onClick={() => setUrlOpen((open) => !open)}
          className="min-h-11 text-[14px] font-semibold text-[var(--color-accent)] hover:underline disabled:opacity-50"
        >
          학교 학사일정 페이지 주소 붙여넣기
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => fileInput.current?.click()}
          className="min-h-11 text-[14px] font-semibold text-[var(--color-accent)] hover:underline disabled:opacity-50"
        >
          사진·PDF 올리기
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="image/*,application/pdf"
          className="sr-only"
          tabIndex={-1}
          aria-label="학사일정 사진이나 PDF"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void sendFile(file);
          }}
        />
      </div>
      {urlOpen && (
        <form
          className="mt-1 flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const body = new FormData();
            body.set("url", url.trim());
            void send(body);
          }}
        >
          <input
            type="url"
            required
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://"
            aria-label="학교 학사일정 페이지 주소"
            className={`${form.field} min-w-0 flex-1 basis-56`}
          />
          <button type="submit" className={plain.main} disabled={pending}>
            보내기
          </button>
        </form>
      )}
      {pending && (
        <p role="status" className="mt-1 text-[13px] text-fg-muted">
          일정을 읽는 중이에요. 1분쯤 걸릴 수 있어요.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-1 break-keep text-[13px] text-[var(--color-urgent-strong)]">
          {error}
        </p>
      )}
    </section>
  );
}
