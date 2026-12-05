import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";

const schema = `exam_v2_${randomUUID().replaceAll("-", "")}`;
const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL });
const owner = randomUUID(),
  other = randomUUID(),
  course = randomUUID(),
  foreign = randomUUID(),
  material = randomUUID(),
  alien = randomUUID(),
  exam = randomUUID();
let created = false,
  checks = 0;
const pass = (s) => {
  checks++;
  console.info(`PASS ${s}`);
};
async function role(name, user, aal, sql, args = []) {
  await db.query("begin");
  try {
    await db.query(`set local role ${name}`);
    await db.query(
      "select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
      [user ?? "", JSON.stringify({ sub: user, aal })],
    );
    const r = await db.query(sql, args);
    await db.query("commit");
    return r;
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
}
const svc = (sql, args = []) => role("service_role", null, "aal2", sql, args);
const profile = (ids) => JSON.stringify({ items: [{ materialIds: ids }] });
try {
  await db.connect();
  await db.query(`create schema ${schema}`);
  created = true;
  await db.query(`grant usage on schema ${schema} to service_role,authenticated,anon;
create table ${schema}.users(id uuid primary key);
create table ${schema}.courses(id uuid primary key,owner_id uuid);
create table ${schema}.materials(id uuid primary key,owner_id uuid,course_id uuid,type text);
grant all on all tables in schema ${schema} to service_role;
create function ${schema}.has_required_assurance() returns boolean language sql stable as $$ select coalesce(auth.jwt()->>'aal','aal1')='aal2' $$;
grant execute on function ${schema}.has_required_assurance() to authenticated;`);
  await db.query(`insert into ${schema}.users values($1),($2)`, [owner, other]);
  await db.query(`insert into ${schema}.courses values($1,$2),($3,$4)`, [
    course,
    owner,
    foreign,
    other,
  ]);
  await db.query(
    `insert into ${schema}.materials values($1,$2,$3,'lecture'),($4,$5,$6,'lecture')`,
    [material, owner, course, alien, other, foreign],
  );
  const sql = await readFile(
    new URL("../supabase/migrations/0045_named_exam_sets_and_drafts.sql", import.meta.url),
    "utf8",
  );
  await db.query(
    sql
      .replaceAll("public.", `${schema}.`)
      .replaceAll("references auth.users(id)", `references ${schema}.users(id)`)
      .replace("notify pgrst, 'reload schema';", ""),
  );
  await svc(
    `insert into ${schema}.course_exam_sets(id,course_id,owner_id,name,profile,revision) values($1,$2,$3,'중간고사',$4,1)`,
    [exam, course, owner, profile([material])],
  );
  await svc(
    `insert into ${schema}.course_exam_sets(course_id,owner_id,name,profile,revision) values($1,$2,'기말고사',$3,1)`,
    [course, owner, profile([material])],
  );
  pass("midterm and final persist separately");
  for (const [who, aal, expected] of [
    [owner, "aal2", 2],
    [other, "aal2", 0],
    [owner, "aal1", 0],
  ]) {
    assert.equal(
      (await role("authenticated", who, aal, `select id from ${schema}.course_exam_sets`)).rowCount,
      expected,
    );
    pass(`exam set isolation (${who === owner ? "owner" : "other"}, ${aal})`);
  }
  for (const [name, run, code] of [
    [
      "anonymous read denied",
      () => role("anon", null, "aal1", `select * from ${schema}.course_exam_sets`),
      "42501",
    ],
    [
      "client write denied",
      () =>
        role("authenticated", owner, "aal2", `update ${schema}.course_exam_sets set name='변경'`),
      "42501",
    ],
    [
      "foreign material denied",
      () =>
        svc(`update ${schema}.course_exam_sets set profile=$1,revision=2 where id=$2`, [
          profile([alien]),
          exam,
        ]),
      "23514",
    ],
    [
      "stale revision denied",
      () => svc(`update ${schema}.course_exam_sets set name='변경' where id=$1`, [exam]),
      "23514",
    ],
    [
      "same-course duplicate exam name denied",
      () =>
        svc(
          `insert into ${schema}.course_exam_sets(course_id,owner_id,name,profile,revision) values($1,$2,'중간고사',$3,1)`,
          [course, owner, profile([])],
        ),
      "23505",
    ],
    [
      "foreign course denied",
      () =>
        svc(
          `insert into ${schema}.course_exam_sets(course_id,owner_id,name,profile,revision) values($1,$2,'타인',$3,1)`,
          [foreign, owner, profile([])],
        ),
      "23514",
    ],
  ]) {
    await assert.rejects(run, (e) => e.code === code);
    pass(name);
  }
  const a = await svc(
    `update ${schema}.course_exam_sets set revision=2 where id=$1 and revision=1 returning revision`,
    [exam],
  );
  const b = await svc(
    `update ${schema}.course_exam_sets set revision=2 where id=$1 and revision=1 returning revision`,
    [exam],
  );
  assert.equal(a.rowCount + b.rowCount, 1);
  pass("compare-and-swap updates exactly once");
  const key = "a".repeat(64);
  await svc(
    `insert into ${schema}.course_exam_drafts(owner_id,course_id,cache_key,question,model_id) values($1,$2,$3,'{}','fixture')`,
    [owner, course, key],
  );
  assert.equal(
    (await role("authenticated", owner, "aal2", `select * from ${schema}.course_exam_drafts`))
      .rowCount,
    1,
  );
  assert.equal(
    (await role("authenticated", other, "aal2", `select * from ${schema}.course_exam_drafts`))
      .rowCount,
    0,
  );
  assert.equal(
    (await role("authenticated", owner, "aal1", `select * from ${schema}.course_exam_drafts`))
      .rowCount,
    0,
  );
  pass("verified draft owner and MFA isolation");
  await assert.rejects(
    () =>
      role("authenticated", owner, "aal2", `update ${schema}.course_exam_drafts set question='{}'`),
    (e) => e.code === "42501",
  );
  pass("clients cannot forge verified drafts");
  await assert.rejects(
    () =>
      svc(
        `insert into ${schema}.course_exam_drafts(owner_id,course_id,cache_key,question,model_id) values($1,$2,$3,'{}','fixture')`,
        [owner, foreign, key],
      ),
    (e) => e.code === "23514",
  );
  pass("foreign draft course denied");
  await db.query(`delete from ${schema}.users where id=$1`, [owner]);
  assert.equal((await svc(`select * from ${schema}.course_exam_sets`)).rowCount, 0);
  assert.equal((await svc(`select * from ${schema}.course_exam_drafts`)).rowCount, 0);
  pass("account deletion cascades both new tables");
  console.info(`${checks} isolated enhancement database checks passed`);
} finally {
  if (created) await db.query(`drop schema ${schema} cascade`);
  await db.end();
}
