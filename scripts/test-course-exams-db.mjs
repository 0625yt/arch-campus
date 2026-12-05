import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";

const schema = `exam_test_${randomUUID().replaceAll("-", "")}`;
const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL });
const owner = randomUUID(),
  other = randomUUID(),
  course = randomUUID(),
  foreign = randomUUID(),
  material = randomUUID(),
  alien = randomUUID();
let checks = 0,
  created = false;
const pass = (s) => {
  checks++;
  process.stdout.write(`PASS ${s}\n`);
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
    new URL("../supabase/migrations/0044_course_exam_profiles.sql", import.meta.url),
    "utf8",
  );
  await db.query(
    sql
      .replaceAll("public.", `${schema}.`)
      .replaceAll("references auth.users(id)", `references ${schema}.users(id)`)
      .replace("notify pgrst, 'reload schema';", ""),
  );
  await svc(
    `insert into ${schema}.course_exam_profiles(course_id,owner_id,profile,revision) values($1,$2,$3,1)`,
    [course, owner, profile([material])],
  );
  pass("valid owned course and material persist");
  assert.equal(
    (await role("authenticated", owner, "aal2", `select * from ${schema}.course_exam_profiles`))
      .rows.length,
    1,
  );
  pass("owner reads profile");
  assert.equal(
    (await role("authenticated", other, "aal2", `select * from ${schema}.course_exam_profiles`))
      .rows.length,
    0,
  );
  pass("other owner cannot read profile");
  assert.equal(
    (await role("authenticated", owner, "aal1", `select * from ${schema}.course_exam_profiles`))
      .rows.length,
    0,
  );
  pass("MFA assurance enforced");
  for (const [name, run, code] of [
    [
      "anonymous read denied",
      () => role("anon", null, "aal1", `select * from ${schema}.course_exam_profiles`),
      "42501",
    ],
    [
      "client write denied",
      () =>
        role(
          "authenticated",
          owner,
          "aal2",
          `update ${schema}.course_exam_profiles set revision=2`,
        ),
      "42501",
    ],
    [
      "foreign course denied",
      () =>
        svc(`insert into ${schema}.course_exam_profiles values($1,$2,$3,1,now())`, [
          foreign,
          owner,
          profile([]),
        ]),
      "23514",
    ],
    [
      "foreign material denied",
      () =>
        svc(`update ${schema}.course_exam_profiles set profile=$1,revision=2 where course_id=$2`, [
          profile([alien]),
          course,
        ]),
      "23514",
    ],
    [
      "stale revision denied",
      () =>
        svc(`update ${schema}.course_exam_profiles set profile=$1 where course_id=$2`, [
          profile([]),
          course,
        ]),
      "23514",
    ],
  ]) {
    await assert.rejects(run, (e) => e.code === code);
    pass(name);
  }
  const a = await svc(
    `update ${schema}.course_exam_profiles set revision=2 where course_id=$1 and revision=1 returning revision`,
    [course],
  );
  const b = await svc(
    `update ${schema}.course_exam_profiles set revision=2 where course_id=$1 and revision=1 returning revision`,
    [course],
  );
  assert.equal(a.rowCount + b.rowCount, 1);
  pass("compare and swap accepts one revision");
  await db.query(`delete from ${schema}.users where id=$1`, [owner]);
  assert.equal((await svc(`select * from ${schema}.course_exam_profiles`)).rowCount, 0);
  pass("account deletion cascades preferences");
  process.stdout.write(`${checks} isolated exam database checks passed\n`);
} finally {
  if (created) await db.query(`drop schema ${schema} cascade`);
  await db.end();
}
