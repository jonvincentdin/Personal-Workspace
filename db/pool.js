import dotenv from "dotenv";
import pg from "pg";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../server/.env") });
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const { Pool } = pg;

let runtimePool = null;

export function getPool(useUnpooled = false) {
  const connectionString = useUnpooled
    ? process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL
    : process.env.DATABASE_URL || process.env.DATABASE_URL_UNPOOLED;

  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Ensure server/.env or .env is present.",
    );
  }

  if (useUnpooled) {
    return new Pool({
      connectionString,
      max: 2,
      ssl: { rejectUnauthorized: false },
    });
  }

  if (!runtimePool) {
    runtimePool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
      ssl: { rejectUnauthorized: false },
    });
  }
  return runtimePool;
}

export async function query(text, params = []) {
  const pool = getPool(false);
  return pool.query(text, params);
}

export async function withTransaction(fn) {
  const pool = getPool(false);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
