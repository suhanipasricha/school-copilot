import { admin } from "./db";
import type { Guardrail, Stage } from "./types";

export class BudgetError extends Error {
  status = 429;
}

export const hourlyLimit = () => Number(process.env.RATE_LIMIT_PER_HOUR || 400);

/** Spend guard for a public demo URL: counts questions in the last hour across all serverless instances (stored in Postgres). */
export async function assertBudget() {
  const [r] = await admin<{ n: number }>("select count(*)::int n from audit_log where at > now() - interval '1 hour'");
  if (r.n >= hourlyLimit()) throw new BudgetError(`Demo budget reached (${hourlyLimit()} questions per hour). Try again later.`);
}

export async function logAudit(e: {
  kind: string; userId: string; role: string; question: string; intent: string | null; outcome: string; mode: string;
  guardrails: Guardrail[]; stages: Stage[]; chunkIds: string[]; latencyMs: number;
}) {
  await admin(
    `insert into audit_log (kind, user_id, role, question, intent, outcome, mode, guardrails, stages, chunk_ids, latency_ms)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [e.kind, e.userId, e.role, e.question.slice(0, 500), e.intent, e.outcome, e.mode, JSON.stringify(e.guardrails.filter((g) => g.triggered)),
     JSON.stringify(e.stages), e.chunkIds, e.latencyMs],
  );
}

export async function auditView(userId: string, role: string) {
  const own = role === "principal" ? "" : "where user_id = $1";
  const params = role === "principal" ? [] : [userId];
  const rows = await admin(
    `select id, at, kind, user_id, role, question, intent, outcome, mode, guardrails, latency_ms, coalesce(array_length(chunk_ids,1),0) chunks
     from audit_log ${own} order by at desc limit 150`, params);
  const [t] = await admin(
    `select count(*)::int total, coalesce(round(avg(latency_ms)),0)::int avg_ms,
            coalesce(round(percentile_cont(0.95) within group (order by latency_ms)),0)::int p95_ms
     from audit_log ${own}`, params);
  const outcomes = await admin(`select outcome, count(*)::int n from audit_log ${own} group by outcome order by n desc`, params);
  const roles = await admin(`select coalesce(role,'unknown') role, count(*)::int n from audit_log ${own} group by 1 order by n desc`, params);
  const guards = await admin(
    `select g->>'id' id, count(*)::int n
     from audit_log a cross join lateral jsonb_array_elements(a.guardrails) g
     ${role === "principal" ? "" : "where a.user_id = $1"} group by 1 order by n desc`, params);
  return { rows, totals: t, outcomes, roles, guards };
}
