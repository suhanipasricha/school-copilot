import { SEED_DOCS, SEED_USERS } from "../data/seed";
import { DEMO_PASSWORD } from "../data/demo";
import { hashPassword } from "../lib/auth";
import { admin, pool } from "../lib/db";
import { scanInjection } from "../lib/guard";
import { storeDocument } from "../lib/ingest";
import { hasGemini, hasOpenAI } from "../lib/llm";
import type { EmbedProvider } from "../lib/embed";

async function main() {
  const wanted = (process.env.EMBEDDINGS || "").toLowerCase();
  const provider: EmbedProvider =
    wanted === "hash" ? "hash"
    : wanted === "gemini" ? "gemini"
    : wanted === "openai" ? "openai"
    : hasOpenAI() ? "openai" : hasGemini() ? "gemini" : "hash";
  if (provider === "openai" && !hasOpenAI()) throw new Error("EMBEDDINGS=openai but OPENAI_API_KEY is not set.");
  if (provider === "gemini" && !hasGemini()) throw new Error("EMBEDDINGS=gemini but GEMINI_API_KEY is not set.");
  console.log(
    provider === "openai" ? "Embeddings: OpenAI text-embedding-3-small"
    : provider === "gemini" ? "Embeddings: Gemini embedding (1536 dimensions)"
    : "Embeddings: local hashed embeddings (no key found). Add GEMINI_API_KEY or OPENAI_API_KEY to .env.local and run `npm run db:seed` again to upgrade.",
  );
  await admin("delete from document_chunks");
  await admin("delete from users");
  await admin("delete from audit_log");
  for (const u of SEED_USERS) {
    await admin("insert into users (id, name, role, department, email, password_hash) values ($1,$2,$3,$4,$5,$6)",
      [u.id, u.name, u.role, u.department, u.email, hashPassword(DEMO_PASSWORD)]);
  }
  console.log(`Seeded ${SEED_USERS.length} users (demo password hashed with scrypt).`);
  for (const d of SEED_DOCS) {
    const uploader = SEED_USERS.find((u) => u.id === d.uploader)!;
    const inj = scanInjection(d.text);
    const n = await storeDocument(
      uploader,
      {
        docId: d.docId, title: d.title, text: d.text, access_level: d.access, department: d.dept, category: d.category, tags: d.tags,
        status: d.status ?? "active", supersedes: d.supersedes ?? null, riskFlags: inj.suspected ? ["injection_suspected"] : [],
      },
      false,
      provider,
    );
    console.log(`  ${d.title}: ${n} chunk(s)${inj.suspected ? "  [injection flagged]" : ""}`);
  }
  await admin("insert into app_meta (key, value) values ('embedding_provider', $1) on conflict (key) do update set value = excluded.value", [provider]);
  console.log(`Seeded ${SEED_DOCS.length} documents.`);
  await pool().end();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
