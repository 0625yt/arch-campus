-- Lets book-review jobs be saved.
--
-- Before: jobs_tool_check (0020) did not list 'book-review', so every book-review draft and
-- rewrite was refused when its job row was inserted, and the student only saw an error.
--
-- Now: 'book-review' is allowed. The other values stay as they were, because old rows may use
-- them. src/lib/data/job-tools.test.ts checks this list against the tools the code uses.

alter table public.jobs drop constraint jobs_tool_check;
alter table public.jobs add constraint jobs_tool_check check (tool in (
  'summarize',
  'quiz',
  'presentation',
  'wizard-cram',
  'wizard-assignment',
  'wizard-exam',
  'syllabus-extract',
  'timetable-extract',
  'post-mortem',
  'convert-pdf',
  'exam-extract',
  'report-checklist',
  'report-structure',
  'chat',
  'chat-free',
  'book-review'
));

notify pgrst, 'reload schema';
