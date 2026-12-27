-- 오답 졸업 루프: 틀린 문제 하나가 "다음 날 같은 문제 → 3~5일 뒤 비슷한 새 문제"를
-- 연속으로 맞혀 졸업하기까지의 단계를 저장한다. 어디서든 다시 틀리면 retry로 돌아간다.
--
-- wrong_items_v(문제별 마지막 채점이 오답)와 review_cards(FSRS 일정)는 그대로 둔다.
-- 이 표는 그 위에 "졸업했는지"만 더한다. 쓰기는 서버(service role)만 한다.

-- quizzes 잠금을 오래 기다리며 운영 조회를 막지 않도록, 잠금을 못 잡으면 바로 실패한다.
set local lock_timeout = '5s';

-- 비슷한 새 문제는 따로 만든 퀴즈에 담고 mode = 'twin'으로 표시한다. 그 문제를 틀려도
-- 자기 루프를 새로 열지 않고, 원래 문제를 다시 retry로 돌린다.
-- 0013이 이름 없이 만든 check라 이름에 기대지 않고 mode를 검사하는 check를 모두 지운다.
do $$
declare
  constraint_name text;
begin
  for constraint_name in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.quizzes'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ~ '\mmode\M'
      and pg_get_constraintdef(c.oid) ~ 'extracted'
  loop
    execute format('alter table public.quizzes drop constraint %I', constraint_name);
  end loop;
end $$;
alter table public.quizzes
  add constraint quizzes_mode_check check (mode in ('generated', 'extracted', 'twin'));

create table if not exists public.wrong_answer_progress (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  question_id integer not null,
  -- 묶음 기준. 문항의 topic을 틀린 시점에 복사해 둔다(퀴즈 JSON을 매번 읽지 않도록).
  topic text check (topic is null or char_length(topic) <= 60),
  stage text not null default 'retry' check (stage in ('retry', 'twin', 'graduated')),
  due_at timestamptz not null default now(),
  misses integer not null default 1 check (misses >= 0),
  -- 비슷한 새 문제. 그 퀴즈가 지워지면 연결만 풀리고 다음에 다시 만든다.
  twin_quiz_id uuid references public.quizzes(id) on delete set null,
  twin_question_id integer,
  last_graded_at timestamptz,
  graduated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, quiz_id, question_id)
);

-- 오늘 다시 풀 문제: 졸업하지 않은 행을 due_at 순으로 읽는다.
create index if not exists wrong_answer_progress_owner_due_idx
  on public.wrong_answer_progress(owner_id, due_at)
  where stage <> 'graduated';

-- 쌍둥이 문제를 채점할 때 원래 문제를 찾고, 퀴즈 삭제 시 연결을 푼다.
create index if not exists wrong_answer_progress_twin_idx
  on public.wrong_answer_progress(twin_quiz_id, twin_question_id)
  where twin_quiz_id is not null;

-- quizzes 삭제 cascade가 표 전체를 훑지 않도록.
create index if not exists wrong_answer_progress_quiz_idx
  on public.wrong_answer_progress(quiz_id);

-- 읽기·쓰기 모두 서버(service role)가 세션의 owner_id로 한다(0058 녹음 표와 같은 방식).
-- 브라우저 키로는 이 표에 닿지 않는다.
alter table public.wrong_answer_progress enable row level security;
revoke all on public.wrong_answer_progress from anon, authenticated, public;
grant all on public.wrong_answer_progress to service_role;

-- 아직 다시 맞히지 않은 기존 오답은 배포 당일부터 "다시 풀기" 단계로 시작한다.
-- 기출에서 그대로 뽑은 문제(mode = 'extracted')는 비슷한 새 문제를 만들지 않으므로 넣지 않는다.
insert into public.wrong_answer_progress (owner_id, quiz_id, question_id, topic, due_at, last_graded_at)
select w.owner_id, w.quiz_id, w.question_id, left(w.topic, 60), now(), w.attempted_at
from public.wrong_items_v w
join public.quizzes q on q.id = w.quiz_id
where q.mode = 'generated'
on conflict (owner_id, quiz_id, question_id) do nothing;

notify pgrst, 'reload schema';
