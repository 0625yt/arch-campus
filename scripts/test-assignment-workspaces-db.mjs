// Real PostgreSQL checks for assignment workspace storage and deletion. Everything runs in one
// transaction that is rolled back, so it is safe against a Preview database.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";

const client = new pg.Client({
  connectionString: process.env.SUPABASE_DB_URL,
  connectionTimeoutMillis: 15000,
});
let checks = 0;
const check = (label, condition) => {
  assert.ok(condition, label);
  checks++;
  process.stdout.write(`PASS ${label}\n`);
};
async function as(role) {
  await client.query("reset role");
  if (role) await client.query(`set local role ${role}`);
}
/** Runs a statement inside a savepoint and returns the Postgres error code, or null. */
async function errorCode(sql, args = []) {
  await client.query("savepoint probe");
  try {
    await client.query(sql, args);
    await client.query("release savepoint probe");
    return null;
  } catch (error) {
    await client.query("rollback to savepoint probe");
    return error.code ?? "unknown";
  }
}
const save = async (owner, scope, id, version, snapshot, title = "과제") =>
  (
    await client.query("select public.save_assignment_workspace($1,$2,$3,$4,$5,$6) as ok", [
      owner,
      scope,
      id,
      title,
      version,
      JSON.stringify(snapshot),
    ])
  ).rows[0].ok;
const read = async (owner, scope, id) =>
  (
    await client.query(
      "select version, snapshot from public.assignment_workspaces where owner_id=$1 and scope=$2 and id=$3",
      [owner, scope, id],
    )
  ).rows[0];

try {
  if (!process.env.SUPABASE_DB_URL) throw new Error("SUPABASE_DB_URL 미설정");
  await client.connect();
  await client.query("begin");
  await client.query("set local statement_timeout = '30s'");
  await client.query("set local lock_timeout = '3s'");
  const installed = await client.query(
    "select to_regclass('public.assignment_workspaces') is not null as ok",
  );
  if (!installed.rows[0].ok) {
    await client.query(
      await readFile(
        new URL("../supabase/migrations/0056_assignment_workspaces.sql", import.meta.url),
        "utf8",
      ),
    );
  }
  const deletionInstalled = await client.query(
    "select to_regclass('public.assignment_project_deletions') is not null as ok",
  );
  if (!deletionInstalled.rows[0].ok) {
    await client.query(
      await readFile(
        new URL("../supabase/migrations/0060_delete_assignment_projects.sql", import.meta.url),
        "utf8",
      ),
    );
  }

  const a = randomUUID();
  const b = randomUUID();
  await client.query("insert into auth.users (id) values ($1), ($2)", [a, b]);
  const project = randomUUID();

  // Ownership: only the server (service_role) may touch the table or the RPC.
  for (const role of ["anon", "authenticated"]) {
    await as(role);
    check(
      `${role}: cannot read workspaces`,
      (await errorCode("select 1 from public.assignment_workspaces limit 1")) === "42501",
    );
    check(
      `${role}: cannot write workspaces`,
      (await errorCode(
        "insert into public.assignment_workspaces values ($1,'projects',$2,'x',1,'{}')",
        [a, project],
      )) === "42501",
    );
    check(
      `${role}: cannot call save RPC`,
      (await errorCode("select public.save_assignment_workspace($1,'projects',$2,'x',1,'{}')", [
        a,
        project,
      ])) === "42501",
    );
    check(
      `${role}: cannot call deletion RPC`,
      (await errorCode("select public.delete_assignment_project($1,$2)", [a, project])) === "42501",
    );
    check(
      `${role}: cannot list deleted projects`,
      (await errorCode("select id from public.assignment_project_deletions")) === "42501",
    );
  }

  // Save and restore through the server role, with version compare-and-swap.
  await as("service_role");
  check("first save accepted", (await save(a, "projects", project, 10, { step: 1 })) === true);
  check("restore returns saved snapshot", (await read(a, "projects", project)).snapshot.step === 1);
  check(
    "identical retry accepted (multi-device keepalive)",
    (await save(a, "projects", project, 10, { step: 1 })) === true,
  );
  check(
    "same version with different content rejected",
    (await save(a, "projects", project, 10, { step: 99 })) === false,
  );
  check("older version rejected", (await save(a, "projects", project, 9, { step: 0 })) === false);
  check("stale writes left data intact", (await read(a, "projects", project)).snapshot.step === 1);
  check("newer version accepted", (await save(a, "projects", project, 11, { step: 2 })) === true);
  const latest = await read(a, "projects", project);
  check("newer version restored", latest.version === "11" && latest.snapshot.step === 2);

  // Isolation between accounts and scopes with the same project id.
  check("other account same id saves separately", await save(b, "projects", project, 1, {}));
  check(
    "other account did not overwrite",
    (await read(a, "projects", project)).snapshot.step === 2,
  );
  check("drafts scope is separate", await save(a, "drafts", project, 1, { draft: true }));
  check("chat scope accepted", await save(a, `chat:${randomUUID()}`, project, 1, {}));
  check(
    "invalid scope rejected",
    (await errorCode("select public.save_assignment_workspace($1,'other',$2,'x',1,'{}')", [
      a,
      project,
    ])) === "23514",
  );
  check(
    "overlong title rejected",
    (await errorCode("select public.save_assignment_workspace($1,'projects',$2,$3,1,'{}')", [
      a,
      randomUUID(),
      "가".repeat(181),
    ])) === "23514",
  );
  check(
    "non-object snapshot rejected",
    (await errorCode("select public.save_assignment_workspace($1,'projects',$2,'x',1,'[]')", [
      a,
      randomUUID(),
    ])) === "23514",
  );

  // Account quota of 500 workspaces; updates still work at the limit.
  await client.query(
    `insert into public.assignment_workspaces (owner_id, scope, id, title, version, snapshot)
     select $1, 'drafts', gen_random_uuid(), 'fill', 1, '{}'
     from generate_series(1, 500 - (select count(*) from public.assignment_workspaces where owner_id = $1))`,
    [a],
  );
  check(
    "501st workspace rejected",
    (await errorCode("select public.save_assignment_workspace($1,'projects',$2,'x',1,'{}')", [
      a,
      randomUUID(),
    ])) === "P0001",
  );
  check("update at limit still accepted", await save(a, "projects", project, 12, { step: 3 }));

  // Deadline link column used by events and push reminders.
  await as(null);
  check(
    "events.assignment_project_id exists",
    (
      await client.query(
        "select 1 from information_schema.columns where table_schema='public' and table_name='events' and column_name='assignment_project_id'",
      )
    ).rowCount === 1,
  );

  await client.query(
    `insert into public.events (owner_id, kind, title, starts_at, assignment_project_id)
     values ($1, 'assignment', '마감', now(), $3), ($2, 'assignment', '마감', now(), $3)`,
    [a, b, project],
  );
  await as("service_role");
  await client.query("select public.delete_assignment_project($1,$2)", [a, project]);
  await client.query("select public.delete_assignment_project($1,$2)", [a, project]);
  check("deleted project stays out of saved workspaces", !(await read(a, "projects", project)));
  check(
    "delayed saves cannot recreate a deleted project",
    (await errorCode("select public.save_assignment_workspace($1,'projects',$2,'x',13,'{}')", [
      a,
      project,
    ])) === "PT410",
  );
  check("deletion preserves the draft scope", Boolean(await read(a, "drafts", project)));
  check(
    "deletion preserves another owner's workspace",
    Boolean(await read(b, "projects", project)),
  );
  check("deletion frees a quota slot", await save(a, "projects", randomUUID(), 1, {}));
  await as(null);
  check(
    "both deadlines are kept and only the deleted owner's deadline is unlinked",
    (
      await client.query(
        `select count(*) filter (where owner_id = $1 and assignment_project_id is null) = 1
            and count(*) filter (where owner_id = $2 and assignment_project_id = $3) = 1 as ok
           from public.events where owner_id in ($1, $2)`,
        [a, b, project],
      )
    ).rows[0].ok,
  );
  check(
    "a deadline saved after deletion stays in the calendar without a broken link",
    (
      await client.query(
        `insert into public.events (owner_id, kind, title, starts_at, assignment_project_id)
         values ($1, 'assignment', '새 마감', now(), $2) returning assignment_project_id`,
        [a, project],
      )
    ).rows[0].assignment_project_id === null,
  );

  // Deleting the account removes every workspace.
  await client.query("delete from auth.users where id = $1", [a]);
  check(
    "account deletion cascades workspaces",
    (
      await client.query(
        "select count(*)::int as n from public.assignment_workspaces where owner_id=$1",
        [a],
      )
    ).rows[0].n === 0,
  );
  check(
    "other account kept",
    (await client.query("select 1 from public.assignment_workspaces where owner_id=$1", [b]))
      .rowCount === 1,
  );
  check(
    "account deletion removes the project deletion record",
    (await client.query("select 1 from public.assignment_project_deletions where owner_id=$1", [a]))
      .rowCount === 0,
  );
  process.stdout.write(`${checks} assignment workspace checks passed; rolling back all changes.\n`);
} catch (error) {
  // Never print connection strings or raw driver error objects.
  process.stderr.write(
    `FAIL assignment workspace verification (${error.code ?? error.name}): ${error instanceof assert.AssertionError ? error.message : "연결 또는 검증 쿼리 실패"}\n`,
  );
  process.exitCode = 1;
} finally {
  await client.query("rollback").catch(() => {});
  await client.end().catch(() => {});
}
