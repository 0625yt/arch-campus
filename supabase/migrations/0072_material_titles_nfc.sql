-- 0072 material titles in NFC: files uploaded from macOS kept decomposed Korean (NFD) titles,
-- which look right but never match typed search text and sort apart from the rest.
-- The app now stores NFC on upload and rename (finalize, finalize-merged, PATCH /api/materials/[id]);
-- this brings the titles already saved in line. Titles only, nothing else on the row changes.

update public.materials
set title = normalize(title, NFC)
where title is not null
  and title is not nfc normalized;
