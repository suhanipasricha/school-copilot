"use client";
import type { Trace as T } from "@/lib/types";
import { ms, Stamp } from "./kit";

export default function Trace({ trace: t }: { trace: T }) {
  const top = Math.max(...t.chunks.map((c) => c.score), 0.0001);
  return (
    <div className="trace">
      <h4>Pipeline, {ms(t.latencyMs)} total</h4>
      <ol className="tl">
        {t.stages.map((s, i) => (
          <li key={i}><b>{s.stage}</b><span className="ms">{ms(s.ms)}</span>{s.detail && <div className="detail">{s.detail}</div>}</li>
        ))}
      </ol>
      <div className="row small muted" style={{ marginBottom: 4 }}>
        <span>Mode: {t.mode === "llm" ? "AI model" : "keyless extract"}</span>
        <span>Embeddings: {t.models.embedding}</span>
        {t.mode === "llm" && <span className="tabular">Tokens: {t.tokens.in} in, {t.tokens.out} out</span>}
      </div>

      <h4>Resolved identity</h4>
      <pre>{`${t.user.id} (${t.user.role}, ${t.user.department})\nread from the users table, never from the request`}</pre>

      {t.route && (
        <>
          <h4>Query routing ({t.route.source === "rules+llm" ? `rules + ${t.models.router}` : "rules"})</h4>
          <pre>{JSON.stringify({ intent: t.route.intent, departments: t.route.departments, codes: t.route.identifiers, risk: t.route.risk, search_query: t.route.rewritten }, null, 2)}</pre>
        </>
      )}

      {t.filter && (
        <>
          <h4>Filter applied before similarity search</h4>
          <pre>{`WHERE ${t.filter.description}`}</pre>
          <div className="small muted" style={{ marginTop: 4 }}>{t.filter.enforcedBy.join(". ")}.</div>
        </>
      )}

      <h4>Retrieved chunks ({t.chunks.length}){t.subqueries.length > 1 ? `, ${t.subqueries.length} sub-queries` : ""}</h4>
      {t.chunks.length === 0 && <div className="small muted">None. Nothing authorised matched, so the answer model was not called.</div>}
      {t.chunks.map((c) => (
        <div className="chunk" key={c.id}>
          <div className="row" style={{ gap: 6 }}>
            <b className="grow">{c.title}</b>
            <Stamp kind={c.access_level}>{c.access_level}</Stamp>
            <span className="tag">{c.department}</span>
            {c.doc_status === "outdated" && <Stamp kind="warn">outdated</Stamp>}
          </div>
          {c.heading && <div className="small faint">{c.heading}</div>}
          <div className="ex">{c.excerpt}</div>
          <div className="small muted tabular">
            vector {c.vec_rank ? `#${c.vec_rank}` : "none"}, keyword {c.kw_rank ? `#${c.kw_rank}` : "none"}, code {c.id_match ? "exact" : "no"}, fused {c.score.toFixed(4)}
          </div>
          <div className="scorebar"><i style={{ width: `${Math.round((c.score / top) * 100)}%` }} /></div>
        </div>
      ))}

      <h4>Guardrails</h4>
      {t.guardrails.map((g) => (
        <div className="g-row" key={g.id}>
          <span className={`dotm ${g.triggered ? (["rbac_prefilter", "citation_check"].includes(g.id) ? "pass" : "fire") : ""}`} />
          <span><b>{g.id}</b>: {g.detail}</span>
        </div>
      ))}
    </div>
  );
}
