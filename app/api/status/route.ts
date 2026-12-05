import { NextResponse } from "next/server";
import { admin } from "@/lib/db";
import { getProvider, providerLabel } from "@/lib/embed";
import { hasLLM, llmLabel, llmProvider, MODELS } from "@/lib/llm";
import { hourlyLimit } from "@/lib/audit";
export const dynamic = "force-dynamic";

export async function GET() {
  const base = {
    answers: hasLLM() ? "llm" : "extractive",
    llmProvider: llmProvider(),
    llmLabel: llmLabel(),
    answerModel: hasLLM() ? MODELS.answer : null,
    routerModel: hasLLM() ? MODELS.router : null,
    hourlyLimit: hourlyLimit(),
  };
  try {
    const [ext] = await admin("select extversion from pg_extension where extname = 'vector'");
    const [rls] = await admin("select relrowsecurity rls, relforcerowsecurity forced from pg_class where relname = 'document_chunks'");
    const [role] = await admin("select count(*)::int n from pg_roles where rolname = 'app_user'");
    const [c] = await admin("select (select count(*) from users)::int users, (select count(distinct doc_id) from document_chunks)::int docs, (select count(*) from document_chunks)::int chunks, (select count(*) from audit_log)::int audit, (select count(*) from audit_log where at > now() - interval '1 hour')::int used");
    const provider = await getProvider();
    return NextResponse.json({
      ...base, db: true, pgvector: ext?.extversion ?? null, rls: !!rls?.rls, appRole: role.n > 0,
      counts: c, seeded: c.users > 0 && c.docs > 0, embeddings: provider, embeddingLabel: providerLabel(provider),
    });
  } catch (e: any) {
    return NextResponse.json({ ...base, db: false, error: e.message, seeded: false });
  }
}
