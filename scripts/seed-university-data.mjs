import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import pg from "pg";

const [schoolsPath, feedsPath] = process.argv.slice(2);
const schools = JSON.parse(await readFile(schoolsPath, "utf8"));
const feeds = JSON.parse(await readFile(feedsPath, "utf8"));
assert.ok(schools.length >= 300);
assert.equal(new Set(schools.map(({ id }) => id)).size, schools.length);
assert.ok(feeds.length >= 1);
for (const feed of feeds) {
  const url = new URL(feed.url);
  assert.ok(
    url.protocol === "https:" &&
      (url.hostname.endsWith(".ac.kr") || url.hostname === "www.skku.edu"),
  );
  assert.ok(feed.events.length >= 10);
}

const project = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
const connectionString = process.env.SUPABASE_DB_URL;
const target = new URL(connectionString);
assert.ok(
  target.hostname === `db.${project}.supabase.co` ||
    decodeURIComponent(target.username).endsWith(`.${project}`),
  "Database project mismatch",
);

const db = new pg.Client({ connectionString, connectionTimeoutMillis: 15000 });
await db.connect();
try {
  await db.query("begin");
  await db.query(
    "select pg_advisory_xact_lock(hashtextextended('arch-campus-university-seed', 0))",
  );
  await db.query(
    `insert into public.universities (id, name, region, campus, school_type, homepage, source_date)
    select id, name, region, campus, school_type, homepage, source_date
    from jsonb_to_recordset($1::jsonb) as s(id text,name text,region text,campus text,school_type text,homepage text,source_date date)
    on conflict (id) do update set name=excluded.name,region=excluded.region,campus=excluded.campus,
      school_type=excluded.school_type,homepage=excluded.homepage,source_date=excluded.source_date`,
    [JSON.stringify(schools)],
  );
  for (const feed of feeds) {
    const school = await db.query(
      "select id from public.universities where name=$1 and ($2::text is null or campus=$2)",
      [feed.school, feed.campus ?? null],
    );
    assert.equal(school.rowCount, 1, `School name requires matching by campus: ${feed.school}`);
    const id = school.rows[0].id;
    await db.query(
      `insert into public.university_calendar_feeds (university_id, academic_year, source_url)
      values ($1,$2,$3) on conflict (university_id, academic_year)
      do update set source_url=excluded.source_url,checked_at=now()`,
      [id, feed.year, feed.url],
    );
    await db.query(
      `insert into public.university_academic_events (university_id, academic_year, starts_on, ends_on, title)
      select $1,$2,e.start,e."end",e.title from jsonb_to_recordset($3::jsonb) as e(start date,"end" date,title text)
      on conflict (university_id,academic_year,starts_on,ends_on,title) do nothing`,
      [id, feed.year, JSON.stringify(feed.events)],
    );
  }
  await db.query("commit");
  process.stdout.write(
    `${schools.length} schools, ${feeds.length} feeds, ${feeds.reduce((sum, feed) => sum + feed.events.length, 0)} source events\n`,
  );
} catch (error) {
  await db.query("rollback");
  console.error(error.code ?? error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
