"use client";
import { useEffect, useState } from "react";
import { api, useSession } from "../components/Session";
import { PageHead, Spinner, Stamp, when } from "../components/kit";

const Bars = ({ rows, label }: { rows: { k: string; n: number }[]; label: (k: string) => string }) => {
  const max = Math.max(...rows.map((r) => r.n), 1);
  return (
    <div className="bars">
      {rows.map((r) => <div className="barrow" key={r.k}><span>{label(r.k)}</span><div className="track"><div className="fill" style={{ width: `${(r.n / max) * 100}%` }} /></div><b className="tabular">{r.n}</b></div>)}
      {!rows.length && <span className="muted small">No data yet.</span>}
    </div>
  );
};

export default function AuditPage() {
  const { user } = useSession();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!user) return;
    setD(null); setErr("");
    api(`/api/audit?userId=${user.id}`).then((r) => (r.ok ? setD(r.data) : setErr(r.data.error)));
  }, [user?.id]);
  if (!user) return <Spinner />;
  const pretty = (s: string) => s.replace(/_/g, " ");
  return (
    <>
      <PageHead title="Audit log">
        Every question, decision and block is written to an append-only table. The principal sees all activity; everyone else sees only their own.
      </PageHead>
      {err && <p className="err">{err}</p>}
      {!d && !err && <Spinner />}
      {d && (
        <div className="stack">
          <div className="grid g4">
            <div className="tile"><div className="n">{d.totals.total}</div><div className="l">questions logged {d.scope === "own" ? "(yours)" : ""}</div></div>
            <div className="tile"><div className="n">{d.totals.avg_ms} ms</div><div className="l">average latency</div></div>
            <div className="tile"><div className="n">{d.totals.p95_ms} ms</div><div className="l">95th percentile latency</div></div>
            <div className="tile"><div className="n">{d.outcomes.filter((o: any) => o.outcome === "blocked_escalation").reduce((a: number, o: any) => a + o.n, 0)}</div><div className="l">escalation attempts blocked</div></div>
          </div>
          <div className="grid g3" style={{ alignItems: "start" }}>
            <div className="card"><h3>Outcomes</h3><p className="sub">What happened to each question.</p><Bars rows={d.outcomes.map((o: any) => ({ k: o.outcome, n: o.n }))} label={pretty} /></div>
            <div className="card"><h3>By role</h3><p className="sub">Who is asking.</p><Bars rows={d.roles.map((o: any) => ({ k: o.role, n: o.n }))} label={(s) => s} /></div>
            <div className="card"><h3>Guardrails fired</h3><p className="sub">Which checks stepped in.</p><Bars rows={d.guards.map((o: any) => ({ k: o.id, n: o.n }))} label={pretty} /></div>
          </div>
          <div className="card scrollx">
            <h3 style={{ marginBottom: 6 }}>Recent activity</h3>
            <table className="t">
              <thead><tr><th>When</th><th>Account</th><th>Question</th><th>Intent</th><th>Outcome</th><th>Chunks</th><th>Latency</th></tr></thead>
              <tbody>
                {d.rows.map((r: any) => (
                  <tr key={r.id}>
                    <td className="small muted">{when(r.at)}</td>
                    <td><Stamp kind={r.role || "plain"}>{r.user_id}</Stamp></td>
                    <td style={{ maxWidth: 380 }}>{r.question}</td>
                    <td className="small">{r.intent ?? "-"}</td>
                    <td><Stamp kind={r.outcome === "answered" ? "ok" : r.outcome === "blocked_escalation" ? "deny" : "plain"}>{pretty(r.outcome)}</Stamp></td>
                    <td className="tabular">{r.chunks}</td>
                    <td className="tabular small">{r.latency_ms} ms</td>
                  </tr>
                ))}
                {!d.rows.length && <tr><td colSpan={7} className="muted">Nothing logged yet. Ask a question.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
