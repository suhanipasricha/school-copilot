import { readFileSync } from "node:fs";
import { Pool } from "pg";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL missing. Copy .env.example to .env.local and fill it in.");
  const pool = new Pool({ connectionString: url, ssl: url.includes("localhost") ? undefined : { rejectUnauthorized: false } });
  const sql = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
  await pool.query(sql);
  console.log("Schema created: users, document_chunks (RLS on), audit_log, search_chunks().");
  await pool.end();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
