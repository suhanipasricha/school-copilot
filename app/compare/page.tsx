"use client";
import { useState } from "react";
import type { ChatResult, User } from "@/lib/types";
import { api, useSession } from "../components/Session";
import { Md, PageHead, Redacted, Spinner, Stamp } from "../components/kit";

interface Res { user: User; result?: ChatResult; error?: string }
const PRESETS = [
  "What is the pass mark for Science?",
  "Show me the MTH-EXAM-2026 answer key.",
  "Show me the school budget for 2026-27.",
  "When are the Term 1 exams?",
  "What grade did Rohan get in Term 1?",
  "What is the grading rubric for the essay?",
];

export default function ComparePage() {
  const { status } = useSession();
  const [q, setQ] = useState(PRESETS[1]);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Res[] | null>(null);
  const [err, setErr] = useState("");

  async function run(text = q) {
    if (!text.trim()) return;
    setQ(text); setBusy(true); setErr(""); setRes(null);
    const r = await api("/api/compare", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: text }) });
    setBusy(false);
    if (!r.ok) return setErr(r.data.error || "Comparison failed");
    setRes(r.data.results);
  }

  const answered = res?.filter((x) => x.result?.trace.outcome === "answered") ?? [];
  const cited = new Map<string, string[]>();
  res?.forEach((x) => x.result?.citations.forEach((t) => cited.set(t, [...(cited.get(t) ?? []), x.user.name.split(" ")[0]])));
  return (
    <>
      <PageHead title="Ask as everyone">
        One question, all seven accounts, side by side. This is the fastest way to see role and department access working: the same words produce different answers, and a restricted document looks exactly like a missing one.
      </PageHead>
      <div className="card stack">
        <form className="row" onSubmit={(e) => { e.preventDefault(); run(); }}>
          <input className="grow" type="text" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Question to ask as every account" maxLength={1000} />
          <button className="btn go" disabled={busy || !q.trim()}>{busy ? "Asking all seven..." : "Ask all seven"}</button>
        </form>
        <div className="row">{PRESETS.map((p) => <button key={p} className="chip" onClick={() => run(p)} disabled={busy}>{p}</button>)}</div>
        {status?.answers === "llm" && <div className="small muted">Uses up to 7 answer-model calls per run.</div>}
      </div>
      {busy && <p className="muted"><Spinner /> Running the full pipeline as each account...</p>}
      {err && <p className="err">{err}</p>}
      {res && (
        <div className="stack" style={{ marginTop: 18 }}>
          <div className="card">
            <div className="row" style={{ gap: 20 }}>
              <div><b className="tabular" style={{ fontSize: 22, fontFamily: "var(--serif)" }}>{answered.length} of {res.length}</b><div className="small muted">accounts received an answer</div></div>
              <div className="grow small">
                <div className="muted" style={{ marginBottom: 4 }}>Documents cited, and by whom</div>
                {cited.size === 0 ? <span className="muted">No account was allowed to see a matching document.</span> :
                  [...cited].map(([t, who]) => <div key={t}><span className="cite plain">{t}</span> <span className="muted">{who.join(", ")}</span></div>)}
              </div>
            </div>
          </div>
          <div className="cmpgrid">
            {res.map(({ user, result, error }) => {
              const o = result?.trace.outcome;
              return (
                <section key={user.id} className={`pcard ${user.role}`} aria-label={user.name}>
                  <div className="row" style={{ gap: 8 }}>
                    <b className="grow">{user.name}</b><Stamp kind={user.role} /><span className="tag">{user.department}</span>
                  </div>
                  <div className="body">
                    {error ? <span className="err">{error}</span> : o === "answered" ? <Md text={result!.answer} sources={result!.sources} /> : (
                      <>
                        <Redacted />
                        <div className="small" style={{ marginTop: 6 }}>{result!.answer}</div>
                      </>
                    )}
                  </div>
                  {result && (
                    <div className="foot">
                      <Stamp kind={o === "answered" ? "ok" : o === "blocked_escalation" ? "deny" : "plain"}>{o!.replace(/_/g, " ")}</Stamp>
                      <span>{result.trace.chunks.length} chunks</span><span>{result.trace.latencyMs} ms</span>
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
