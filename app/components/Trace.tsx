"use client";
import type { Trace as T } from "@/lib/types";
import { ms, Stamp } from "./kit";

const GUARD_LABEL: Record<string, string> = {
  rbac_prefilter: "Search limited to your documents",
  citation_check: "Sources checked",
};

export default function Trace({ trace: t }: { trace: T }) {
  const top = Math.max(...t.chunks.map((c) => c.score), 0.0001);
  const docs = [...new Map(t.chunks.map((c) => [c.title, c])).values()];
  return (
    <div className="trace">
      <h4>Steps, {ms(t.latencyMs)} total</h4>
      <ol className="tl">
        {t.stages.map((s, i) => (
          <li key={i}><b>{s.stage}</b><span className="ms">{ms(s.ms)}</span>{s.detail && <div className="detail">{s.detail}</div>}</li>
        ))}
      </ol>

      <h4>Sources used ({docs.length})</h4>
      {docs.length === 0 && <div className="small muted">None. Nothing you can see matched, so no answer was written.</div>}
      {docs.map((c) => (
        <div className="row small" key={c.title} style={{ gap: 6, marginBottom: 4 }}>
          <span className="grow">{c.title}</span><Stamp kind={c.access_level}>{c.access_level}</Stamp>
        </div>
      ))}

      <h4>Safety checks</h4>
      {t.guardrails.map((g) => (
        <div className="g-row" key={g.id}>
          <span className={`dotm ${g.triggered ? (["rbac_prefilter", "citation_check"].includes(g.id) ? "pass" : "fire") : ""}`} />
          <span>{GUARD_LABEL[g.id] ?? g.id.replace(/_/g, " ")}</span>
        </div>
      ))}

      <details className="more">
        <summary>Technical details</summary>
        <h4>Identity</h4>
        <pre>{`${t.user.id} (${t.user.role}, ${t.user.department})\nfrom the signed session cookie, role read from the users table`}</pre>
        {t.route && (
          <>
            <h4>Query routing ({t.route.source === "rules+llm" ? `rules + ${t.models.router}` : "rules"})</h4>
            <pre>{JSON.stringify({ intent: t.route.intent, departments: t.route.departments, codes: t.route.identifiers, risk: t.route.risk, search_query: t.route.rewritten }, null, 2)}</pre>
          </>
        )}
        {t.filter && (
          <>
            <h4>Filter applied before search</h4>
            <pre>{`WHERE ${t.filter.description}`}</pre>
            <div className="small muted" style={{ marginTop: 4 }}>{t.filter.enforcedBy.join(". ")}.</div>
          </>
        )}
        <h4>Retrieved passages ({t.chunks.length})</h4>
        {t.chunks.map((c) => (
          <div className="chunk" key={c.id}>
            <b>{c.title}</b>{c.heading && <span className="small faint"> · {c.heading}</span>}
            <div className="ex">{c.excerpt}</div>
            <div className="small muted tabular">
              vector {c.vec_rank ? `#${c.vec_rank}` : "none"}, keyword {c.kw_rank ? `#${c.kw_rank}` : "none"}, code {c.id_match ? "exact" : "no"}, fused {c.score.toFixed(4)}
            </div>
            <div className="scorebar"><i style={{ width: `${Math.round((c.score / top) * 100)}%` }} /></div>
          </div>
        ))}
        <h4>Safety check details</h4>
        {t.guardrails.map((g) => <div className="small" key={g.id} style={{ marginBottom: 4 }}><b>{g.id}</b>: {g.detail}</div>)}
        <div className="small muted" style={{ marginTop: 8 }}>
          Mode: {t.mode === "llm" ? "AI model" : "quoted extract"} · Embeddings: {t.models.embedding}{t.mode === "llm" ? ` · Tokens: ${t.tokens.in} in, ${t.tokens.out} out` : ""}
        </div>
      </details>
    </div>
  );
}
