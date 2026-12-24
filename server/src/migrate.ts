import { readdir, readFile } from "node:fs/promises";
import type { Pool } from "./db.js";

const migrationsDir = new URL("../migrations/", import.meta.url);
const LOCK_ID = 727_001; // any number, as long as every instance uses the same one

/** Applies the .sql files that haven't run yet, in file name order. */
export async function runMigrations(pool: Pool): Promise<void> {
  const files = (await readdir(migrationsDir)).filter((name) => name.endsWith(".sql")).sort();
  const client = await pool.connect();
  try {
    // Two servers starting at once must not run the same migration twice.
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_ID]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows } = await client.query<{ name: string }>("SELECT name FROM schema_migrations");
    const applied = new Set(rows.map((row) => row.name));

    for (const name of files) {
      if (applied.has(name)) continue;
      const sql = await readFile(new URL(name, migrationsDir), "utf8");
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
      await client.query("COMMIT");
    }
  } finally {
    // Closing the connection releases the lock and undoes a half-finished migration.
    client.release(true);
  }
}
