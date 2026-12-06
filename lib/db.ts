import { Pool, type PoolClient } from "pg";
import type { User } from "./types";

declare global {
  // eslint-disable-next-line no-var
  var __pgPool: Pool | undefined;
}

const dec = (s: string) => {
  try { return decodeURIComponent(s); } catch { return s; }
};

/** Tolerant DATABASE_URL parser: accepts a raw "@" or "#" inside the password, which breaks the standard URL parser. */
export function parseDbUrl(raw: string) {
  const m = raw.trim().match(/^postgres(?:ql)?:\/\/(.*)$/s);
  if (!m) throw new Error("DATABASE_URL must start with postgresql://");
  const rest = m[1];
  const at = rest.lastIndexOf("@");
  if (at < 0) throw new Error("DATABASE_URL is missing the @host part");
  const userinfo = rest.slice(0, at);
  const hostpart = rest.slice(at + 1);
  const colon = userinfo.indexOf(":");
  const user = dec(colon < 0 ? userinfo : userinfo.slice(0, colon));
  const password = colon < 0 ? "" : dec(userinfo.slice(colon + 1));
  const [hostport, ...dbParts] = hostpart.split("/");
  const database = (dbParts.join("/") || "postgres").split("?")[0];
  const [host, port] = hostport.split(":");
  return { user, password, host, port: Number(port || 5432), database };
}

export function pool(): Pool {
  if (!globalThis.__pgPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    const cfg = parseDbUrl(url);
    const local = ["localhost", "127.0.0.1"].includes(cfg.host);
    globalThis.__pgPool = new Pool({ ...cfg, ssl: local ? undefined : { rejectUnauthorized: false }, max: 4 });
  }
  return globalThis.__pgPool;
}

/** Admin/system queries (user lookup, audit log, seeding). Never used to read documents for an answer. */
export async function admin<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const r = await pool().query(sql, params);
  return r.rows as T[];
}

export async function getUser(id: string): Promise<User | null> {
  const rows = await admin<User>("select id, name, role, department from users where id = $1", [id]);
  return rows[0] ?? null;
}

export async function listUsers(): Promise<(User & { email: string })[]> {
  return admin<User & { email: string }>(
    "select id, name, role, department, email from users order by case role when 'principal' then 0 when 'teacher' then 1 else 2 end, department",
  );
}

/** Run fn in a transaction as the low-privilege role app_user with the active user bound.
 *  Row-Level Security therefore applies to every statement inside fn. */
export async function withUser<T>(userId: string, fn: (c: PoolClient) => Promise<T>, opts: { rollback?: boolean } = {}): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE app_user");
    await client.query("SET LOCAL search_path = public, extensions");
    await client.query("select set_config('app.user_id', $1, true)", [userId]);
    const out = await fn(client);
    await client.query(opts.rollback ? "ROLLBACK" : "COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export const vec = (v: number[]) => `[${v.join(",")}]`;
