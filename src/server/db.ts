import { Pool, type PoolClient } from "pg";
import { createHash } from "node:crypto";

let pool: Pool | undefined;
export function db() {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL required");
    const url = new URL(process.env.DATABASE_URL);
    if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
      url.searchParams.set("sslmode", "verify-full");
    pool = new Pool({
      connectionString: url.href,
      max: 6,
      connectionTimeoutMillis: 12000,
      idleTimeoutMillis: 30000,
      query_timeout: 15000,
    });
    pool.on("error", () => console.error("Idle database connection lost"));
  }
  return pool;
}
export async function tx<T>(fn: (c: PoolClient) => Promise<T>) {
  const c = await db().connect();
  try {
    await c.query("BEGIN");
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
export class Fault extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
export async function budget(
  c: PoolClient,
  key: string,
  limit: number,
  seconds = 86400,
  units = 1,
) {
  const period = Math.floor(Date.now() / 1000 / seconds);
  const r = await c.query(
    `INSERT INTO practice.buckets VALUES ($1,$2,$3,to_timestamp($4))
 ON CONFLICT(key,period) DO UPDATE SET used=practice.buckets.used+$3 RETURNING used`,
    [hash(key), period, units, (period + 1) * seconds],
  );
  if (r.rows[0].used > limit)
    throw new Fault(
      429,
      "Usage limit reached. Try again later or continue in text.",
    );
}
