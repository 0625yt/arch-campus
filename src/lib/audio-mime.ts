/**
 * Audio container helpers with no schema library, so client code that runs on every
 * dashboard page (the lecture upload strip) does not pull zod into the shared bundle.
 */

const AUDIO_EXTENSIONS: Record<string, string> = {
  "audio/webm": "webm",
  "video/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "video/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/m4a": "m4a",
  "audio/aac": "aac",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/flac": "flac",
};

const EXTENSION_MIME: Record<string, string> = {
  webm: "audio/webm",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  aac: "audio/aac",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  flac: "audio/flac",
};

/** Drops codec parameters ("audio/webm;codecs=opus" → "audio/webm"). */
export function normalizeAudioMime(mime: string | null | undefined, filename = ""): string | null {
  const base = (mime ?? "").split(";")[0].trim().toLowerCase();
  if (AUDIO_EXTENSIONS[base]) return base;
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  return EXTENSION_MIME[ext] ?? null;
}

export function audioExtension(mime: string): string {
  return AUDIO_EXTENSIONS[mime] ?? "bin";
}
