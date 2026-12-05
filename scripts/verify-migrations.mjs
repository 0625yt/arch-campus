#!/usr/bin/env node
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import pg from "pg";

async function verifyMigrations() {
  const apiRef = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split(".")[0];
  const connectionString = process.env.SUPABASE_DB_URL;
  const dbUrl = new URL(connectionString);
  assert.ok(
    dbUrl.hostname === `db.${apiRef}.supabase.co` ||
      decodeURIComponent(dbUrl.username).endsWith(`.${apiRef}`),
    "API and database project must match",
  );

  const files = await readdir(new URL("../supabase/migrations/", import.meta.url));
  const expected = files.flatMap((file) => {
    const match = /^(\d+)_.+\.sql$/u.exec(file);
    return match ? [{ file, version: match[1] }] : [];
  });
  const expectedVersions = new Set(expected.map(({ version }) => version));
  assert.equal(expected.length, expectedVersions.size, "Duplicate migration versions found");

  const db = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000 });
  try {
    await db.connect();
    await db.query("begin read only");
    await db.query("set local statement_timeout = '10s'");
    const { rows } = await db.query("select version from supabase_migrations.schema_migrations");
    const versions = new Set(rows.map(({ version }) => version));
    const missing = expected.filter(({ version }) => !versions.has(version));
    const extra = [...versions].filter((version) => !expectedVersions.has(version)).sort();
    await db.query("rollback");

    console.info(
      `Migrations recorded in the database: ${expected.length - missing.length}/${expected.length}`,
    );
    for (const { file } of missing) console.warn(`Missing: ${file}`);
    for (const version of extra) console.warn(`Recorded in the database only: ${version}`);
    if (missing.length || extra.length) process.exitCode = 1;
  } finally {
    await db.end();
  }
}

try {
  await verifyMigrations();
} catch (error) {
  const reason =
    error instanceof assert.AssertionError ? error.message : (error.code ?? error.name);
  console.error(
    `Migration status could not be checked (${reason}). Verify the connection and schema history.`,
  );
  process.exitCode = 1;
}
