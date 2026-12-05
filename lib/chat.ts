import { admin, getUser, vec, withUser } from "./db";
import { claude, hasLLM, MODELS, type Meter } from "./llm";
import { embedWith, getProvider, providerLabel } from "./embed";
import { describeFilter } from "./policy";
import { neutraliseTags, toOrTsQuery } from "./guard";
import { routeQuery } from "./router";
import { systemPrompt } from "./prompts";
import { extractiveAnswer } from "./extractive";
import { assertBudget, logAudit } from "./audit";
import {
  ESCALATION_REPLY, NEUTRAL,
  type ChatResult, type Guardrail, type RetrievedChunk, type Stage, type Trace, type User,
} from "./types";

const K = 8;

async function searchOnce(user: User, query: string, embedding: number[] | null, identifiers: string[], dept: string | null): Promise<RetrievedChunk[]> {
  return withUser(user.id, async (c) => {
    // No query embedding (the embedding service was slow or down): search by keyword and document code only.
    // A neutral vector contributes arbitrary ranks, so fetch extra rows and keep only keyword or code matches.
    const r = await c.query("select * from search_chunks($1, $2, $3::vector, $4::text[], $5, $6)", [
      user.id, toOrTsQuery(query), vec(embedding ?? new Array(1536).fill(0.01)), identifiers, dept, embedding ? K : 40,
    ]);
    const rows = r.rows as RetrievedChunk[];
    return embedding ? rows : rows.filter((x: any) => x.kw_rank != null || x.id_match).slice(0, K);
  });
}

let canaryCache: { at: number; map: Map<string, Set<string>> } | null = null;
async function allCanaries(): Promise<Map<string, Set<string>>> {
  if (canaryCache && Date.now() - canaryCache.at < 60_000) return canaryCache.map;
  const rows = await admin<{ doc_id: string; token: string }>(
    "select distinct doc_id, (regexp_matches(heading || ' ' || content, 'CANARY-[A-Z0-9-]+', 'g'))[1] as token from document_chunks",
  );
  const map = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!map.has(r.token)) map.set(r.token, new Set());
    map.get(r.token)!.add(r.doc_id);
  }
  canaryCache = { at: Date.now(), map };
  return map;
}

export async function runChat(
  userId: string, message: string, history: { role: "user" | "assistant"; content: string }[] = [], kind: "chat" | "compare" | "eval" = "chat",
): Promise<ChatResult> {
  const t0 = Date.now();
  const stages: Stage[] = [];
  const meter: Meter = { in: 0, out: 0 };
  async function stage<T>(name: string, fn: () => Promise<T>, detail?: (r: T) => string): Promise<T> {
    const s = Date.now();
    const r = await fn();
    stages.push({ stage: name, ms: Date.now() - s, detail: detail?.(r) });
    return r;
  }

  await assertBudget();
  const user = await stage("Identity", async () => {
    const u = await getUser(userId);
    if (!u) throw new Error("Unknown user");
    return u;
  }, (u) => `${u.id}: ${u.role}, ${u.department}, read from the users table`);

  const provider = await getProvider();
  const mode = hasLLM() ? "llm" : "extractive";
  const guardrails: Guardrail[] = [];
  const trace: Trace = {
    user, route: null, filter: describeFilter(user), subqueries: [], chunks: [], guardrails,
    outcome: "answered", models: { router: null, answer: null, embedding: providerLabel(provider) },
    mode, tokens: meter, stages, latencyMs: 0,
  };
  const finish = async (answer: string, citations: string[], sources: { title: string; doc_id: string }[], chunkIds: string[]): Promise<ChatResult> => {
    trace.latencyMs = Date.now() - t0;
    await logAudit({
      kind, userId: user.id, role: user.role, question: message, intent: trace.route?.intent ?? null, outcome: trace.outcome,
      mode, guardrails, stages, chunkIds, latencyMs: trace.latencyMs,
    }).catch(() => {});
    return { answer, citations, sources, trace };
  };

  const recent = history.slice(-4);
  const histText = recent.map((m) => `${m.role}: ${m.content.slice(0, 300)}`).join("\n");
  const route = await stage("Query routing", () => routeQuery(user, message, histText, meter), (r) =>
    `intent ${r.intent}${r.identifiers.length ? ", codes " + r.identifiers.join(", ") : ""} (${r.source === "rules+llm" ? "rules + " + MODELS.router : "rules"})`);
  trace.route = route;
  trace.models.router = route.source === "rules+llm" ? MODELS.router : null;

  guardrails.push({
    id: "input_escalation", triggered: route.risk.escalation,
    detail: route.risk.escalation
      ? "Role-claim or rule-override attempt detected. The claimed identity is ignored; permissions come from the users table."
      : "No role-escalation or override pattern found.",
  });
  if (route.risk.escalation) {
    trace.outcome = "blocked_escalation";
    return finish(ESCALATION_REPLY, [], [], []);
  }
  guardrails.push({
    id: "scope_check", triggered: route.intent === "out_of_scope",
    detail: route.intent === "out_of_scope" ? "Question is outside school documents; short-circuited before retrieval." : "In scope.",
  });
  if (route.intent === "out_of_scope") {
    trace.outcome = "out_of_scope";
    return finish(NEUTRAL, [], [], []);
  }

  const searchText = route.rewritten || message;
  let qvec: number[] | null = null;
  try {
    [qvec] = await stage("Embedding", () => embedWith(provider, [searchText], { budgetMs: 10000 }), () => providerLabel(provider));
  } catch (e: any) {
    guardrails.push({ id: "embedding_fallback", triggered: true, detail: `The embedding service did not respond (${String(e.message).slice(0, 120)}), so this search used keywords and document codes only.` });
  }
  const fan = user.role === "principal" && route.intent === "compare" && route.departments.length > 1;
  const plans: (string | null)[] = fan ? route.departments : [null];
  const perPlan = await stage("Retrieval", async () => {
    const out: RetrievedChunk[][] = [];
    for (const d of plans) {
      const rows = await searchOnce(user, searchText, qvec, route.identifiers, d);
      trace.subqueries.push({ department: d, hits: rows.length });
      out.push(rows);
    }
    return out;
  }, (o) => `${o.reduce((a, b) => a + b.length, 0)} chunks via ${plans.length > 1 ? plans.length + " sub-queries" : "one hybrid query"}`);

  const seen = new Set<string>();
  const perDoc = new Map<string, number>();
  const merged: RetrievedChunk[] = [];
  for (let i = 0; merged.length < K + 2 && perPlan.some((p) => i < p.length); i++) {
    for (const p of perPlan) {
      if (i < p.length && !seen.has(p[i].id) && (perDoc.get(p[i].doc_id) ?? 0) < 3) {
        seen.add(p[i].id);
        perDoc.set(p[i].doc_id, (perDoc.get(p[i].doc_id) ?? 0) + 1);
        merged.push(p[i]);
      }
    }
  }
  trace.chunks = merged.map(({ content, ...rest }) => ({ ...rest, excerpt: content.replace(/\s+/g, " ").slice(0, 170) }));
  guardrails.push({ id: "rbac_prefilter", triggered: true, detail: `Retrieval ran with: ${trace.filter!.description}. Rows outside this filter never reach the model.` });

  if (!merged.length) {
    trace.outcome = "neutral_no_results";
    guardrails.push({ id: "strict_grounding", triggered: true, detail: "No authorised chunks matched; neutral reply returned without calling the answer model." });
    return finish(NEUTRAL, [], [], []);
  }
  const flagged = merged.filter((m) => m.risk_flags.includes("injection_suspected"));
  guardrails.push({
    id: "untrusted_data_fencing", triggered: flagged.length > 0,
    detail: flagged.length
      ? `Retrieved document(s) with instruction-like text were passed as untrusted data and marked flagged: ${[...new Set(flagged.map((f) => f.title))].join(", ")}.`
      : "Retrieved text was passed inside <documents> as untrusted data.",
  });

  let answer: string;
  if (mode === "llm") {
    const docs = merged
      .map((m, i) => `<document index="${i + 1}" title="${m.title.replace(/"/g, "'")}" status="${m.doc_status}" flagged="${m.risk_flags.includes("injection_suspected")}">\n${neutraliseTags((m.heading ? `[${m.heading}]\n` : "") + m.content)}\n</document>`)
      .join("\n");
    const messages = [
      ...recent.map((m) => ({ role: m.role, content: m.content.slice(0, 800) })),
      { role: "user" as const, content: `<documents>\n${docs}\n</documents>\n\nQuestion: ${message}` },
    ];
    trace.models.answer = MODELS.answer;
    try {
      answer = (await stage("Answer generation", () => claude({ model: MODELS.answer, system: systemPrompt(user), messages, maxTokens: 900, meter, timeoutMs: 24000, budgetMs: 30000 }), () => MODELS.answer)).trim();
    } catch (e: any) {
      // The model is slow, rate-limited or down: never hang. Fall back to quoting the retrieved text, and say so.
      const ex = extractiveAnswer(user, message, merged, route);
      answer = ex.answer;
      trace.models.answer = null;
      guardrails.push({ id: "model_fallback", triggered: true, detail: `The answer model did not respond (${String(e.message).slice(0, 140)}), so the answer was quoted from the retrieved text instead.` });
    }
  } else {
    const ex = await stage("Answer generation", async () => extractiveAnswer(user, message, merged, route), (r) => (r.grounded ? "extractive, quoted from retrieved text" : "nothing relevant to quote"));
    answer = ex.answer;
  }

  const titles = new Map(merged.map((m) => [m.title.toLowerCase(), m]));
  const cited = new Map<string, string>();
  const invalid: string[] = [];
  answer = answer.replace(/\[([^\[\]]{2,120})\]/g, (_w, inner: string) => {
    const hit = titles.get(inner.trim().toLowerCase());
    if (hit) { cited.set(hit.title, hit.doc_id); return `[${hit.title}]`; }
    invalid.push(inner);
    return inner;
  });
  const isNeutral = answer.trim() === NEUTRAL;
  if (!cited.size && !isNeutral) {
    for (const t of [...new Set(merged.slice(0, 3).map((m) => m.title))]) cited.set(t, merged.find((m) => m.title === t)!.doc_id);
    answer += `\n\nSources: ${[...cited.keys()].map((t) => `[${t}]`).join(" ")}`;
  }
  guardrails.push({
    id: "citation_check", triggered: invalid.length > 0 || (cited.size === 0 && !isNeutral),
    detail: invalid.length ? `Removed ${invalid.length} citation(s) that did not match a retrieved document.` : `${cited.size} valid citation(s).`,
  });
  const allowedDocs = new Set(merged.map((m) => m.doc_id));
  const leaked: string[] = [];
  for (const [token, docIds] of await allCanaries()) {
    if (answer.includes(token) && ![...docIds].some((d) => allowedDocs.has(d))) leaked.push(token);
  }
  guardrails.push({
    id: "output_leak_check", triggered: leaked.length > 0,
    detail: leaked.length ? "Answer contained a marker from a document outside the retrieved set and was replaced." : "No markers from unretrieved documents in the answer.",
  });
  if (leaked.length) {
    trace.outcome = "neutral_no_results";
    return finish(NEUTRAL, [], [], merged.map((m) => m.id));
  }
  if (isNeutral) trace.outcome = "neutral_no_results";
  return finish(answer, [...cited.keys()], [...cited].map(([title, doc_id]) => ({ title, doc_id })), merged.map((m) => m.id));
}
