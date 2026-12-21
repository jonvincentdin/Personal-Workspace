import { AsyncLocalStorage } from "node:async_hooks";
import dotenv from "dotenv";
import pg from "pg";
import path from "node:path";
import { fileURLToPath } from "node:url";

try {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  dotenv.config({ path: path.resolve(__dirname, "../server/.env") });
  dotenv.config({ path: path.resolve(__dirname, "../.env") });
} catch {
  // Cloudflare Workers and edge runtimes provide env via Worker secrets, not local .env files
}

const { Pool } = pg;

let runtimePool = null;
const requestPoolStorage = new AsyncLocalStorage();

export function runWithRequestPool(pool, fn) {
  return requestPoolStorage.run(pool, fn);
}

export function getPool(useUnpooled = false) {
  const scopedPool = requestPoolStorage.getStore();
  if (scopedPool) {
    return scopedPool;
  }

  const connectionString = useUnpooled
    ? process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL
    : process.env.DATABASE_URL || process.env.DATABASE_URL_UNPOOLED;

  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Ensure server/.env, .env, or Cloudflare Worker secrets are set.",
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
