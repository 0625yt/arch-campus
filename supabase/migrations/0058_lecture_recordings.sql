-- 강의 녹음: 받아쓰기, 핵심 요약, 강의자료 연결, 교수님 강조 포인트.
--
-- 접근 모델: 0056(assignment_workspaces)과 같이 서버(service_role)만 읽고 쓴다.
-- 모든 API 라우트는 getOwnerId()로 세션을 확인한 뒤 owner_id를 조건에 넣는다.
-- 녹음 원본은 교수님 저작물·다른 학생 음성을 담을 수 있어, 기본값은 받아쓰기 직후 서버 사본 삭제다
-- (LECTURE_AUDIO_RETENTION_DAYS). 재생은 녹음한 기기의 IndexedDB 사본으로 한다.

create table public.lecture_recordings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  title text not null check (char_length(title) between 1 and 120),
  source text not null check (source in ('record', 'upload')),
  recorded_at timestamptz not null default now(),
  duration_seconds integer not null check (duration_seconds between 1 and 4 * 60 * 60),
  mime_type text not null check (char_length(mime_type) <= 100),
  size_bytes bigint not null check (size_bytes between 1 and 52428800),
  storage_path text check (char_length(storage_path) <= 300),
  audio_expires_at timestamptz,
  audio_deleted_at timestamptz,
  status text not null default 'uploading'
    check (status in ('uploading', 'processing', 'ready', 'error')),
  stage text check (stage in ('transcribing', 'organizing')),
  error_message text check (char_length(error_message) <= 500),
  -- [{ "at": 초, "kind": "important" | "memo", "note": "..." }]
  bookmarks jsonb not null default '[]'::jsonb
    check (jsonb_typeof(bookmarks) = 'array' and octet_length(bookmarks::text) <= 60000),
  -- gemini: paid transcription (counts toward monthly minutes), live: free in-browser recognition
  transcript_source text check (transcript_source in ('gemini', 'live')),
  -- [{ "start": 초, "text": "..." }]
  transcript jsonb
    check (transcript is null or (jsonb_typeof(transcript) = 'array' and octet_length(transcript::text) <= 1500000)),
  -- 요약·강조 포인트·자료 연결 (LectureNotes 스키마)
  notes jsonb
    check (notes is null or (jsonb_typeof(notes) = 'object' and octet_length(notes::text) <= 400000)),
  linked_material_ids uuid[] not null default '{}' check (cardinality(linked_material_ids) <= 5),
  consent_at timestamptz not null,
  cost_usd numeric(10, 6) not null default 0,
  processing_started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index lecture_recordings_owner_course_idx
  on public.lecture_recordings (owner_id, course_id, recorded_at desc);
create index lecture_recordings_owner_month_idx
  on public.lecture_recordings (owner_id, processing_started_at)
  where processing_started_at is not null;
create index lecture_recordings_audio_expiry_idx
  on public.lecture_recordings (audio_expires_at)
  where audio_deleted_at is null and audio_expires_at is not null;

alter table public.lecture_recordings enable row level security;
revoke all on public.lecture_recordings from anon, authenticated, public;
grant all on public.lecture_recordings to service_role;

-- 녹음 원본 버킷. 50MB는 Supabase 무료 요금제의 파일 상한과 같다.
-- 정책을 만들지 않아 브라우저는 서버가 발급한 서명 URL로만 올리고 읽는다.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'lecture-audio',
  'lecture-audio',
  false,
  52428800,
  array[
    'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac',
    'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/flac', 'video/webm', 'video/mp4'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
