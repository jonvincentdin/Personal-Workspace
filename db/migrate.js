import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getPool } from "./pool.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(__dirname, "migrations");

export async function runMigrations() {
  const pool = getPool(true);
  const client = await pool.connect();
  const applied = [];
  let lockAcquired = false;
  try {
    await client.query("SELECT pg_advisory_lock(hashtext('folio:db:migrations'))");
    lockAcquired = true;
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const existing = await client.query(
        "SELECT version FROM schema_migrations WHERE version = $1",
        [file],
      );
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      await client.query("BEGIN");
      await client.query(sql);
      if (!existing.rowCount) {
        await client.query(
          "INSERT INTO schema_migrations (version) VALUES ($1)",
          [file],
        );
      }
      await client.query("COMMIT");
      applied.push(file);
    }
    return applied;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    if (lockAcquired) {
      await client
        .query("SELECT pg_advisory_unlock(hashtext('folio:db:migrations'))")
        .catch(() => {});
    }
    client.release();
    await pool.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runMigrations()
    .then((files) => {
      console.log(`Migrations applied successfully: ${files.join(", ")}`);
      process.exit(0);
    })
    .catch((err) => {
      console.error("Migration failed:", err.message);
      process.exit(1);
    });
}
