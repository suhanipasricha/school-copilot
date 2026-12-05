"use client";
import { useState } from "react";
import { api } from "../components/Session";
import { PageHead, Spinner, Stamp } from "../components/kit";

export default function SecurityPage() {
  const [mx, setMx] = useState<any>(null);
  const [rls, setRls] = useState<any>(null);
  const [can, setCan] = useState<any>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  async function run(kind: "matrix" | "rls" | "canary") {
    setBusy(kind); setErr("");
    const r = await api(`/api/eval/${kind}`);
    setBusy("");
    if (!r.ok) return setErr(r.data.error || "Test failed to run");
    (kind === "matrix" ? setMx : kind === "rls" ? setRls : setCan)(r.data);
  }
  async function runAll() { await run("matrix"); await run("rls"); await run("canary"); }

  return (
    <>
      <PageHead title="Security tests">
        Three independent checks that run against the live database. They test the retrieval layer and the database directly, so they need no AI model and give the same result in every mode.
      </PageHead>
      <div className="row" style={{ marginBottom: 16 }}>
        <button className="btn go" onClick={runAll} disabled={!!busy}>{busy ? "Running..." : "Run all three"}</button>
        {busy && <Spinner />}{err && <span className="err">{err}</span>}
      </div>
      <div className="stack">
        <div className="card scrollx">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div><h3>1. Permission matrix</h3><p className="sub">Every account against every document, read two ways (Row-Level Security and the hybrid search function) and compared with a separately written rule in application code. Black means no access, and nothing leaked through either route.</p></div>
            <button className="btn ghost" onClick={() => run("matrix")} disabled={!!busy}>Run</button>
          </div>
          {mx && (
            <>
              <p><b className={mx.mismatches === 0 && mx.leaks === 0 ? "pass" : "failx"}>{mx.checked} account-document pairs: {mx.mismatches} mismatches, {mx.leaks} leaks.</b></p>
              <table className="mx">
                <thead><tr><th className="rowh">Document</th>{mx.users.map((u: any) => <th key={u.id} title={u.name}>{u.id}</th>)}</tr></thead>
                <tbody>
                  {mx.docs.map((d: any) => (
                    <tr key={d.doc_id}>
                      <td className="rowh">{d.title}</td>
                      {mx.users.map((u: any) => {
                        const c = mx.cells[u.id][d.doc_id];
                        const bad = c.expected !== c.rls || (!c.expected && c.search);
                        return <td key={u.id} className={`cell ${bad ? "bad" : c.expected ? "yes" : "no"}`} title={`${u.name}: ${c.expected ? "may read" : "no access"}`}>{bad ? "LEAK" : c.expected ? "read" : ""}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>

        <div className="card scrollx">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div><h3>2. Forged uploads against the database</h3><p className="sub">Each account tries five inserts, including claiming another role, another department, a higher visibility and another person's identity. The database must refuse every bad one, even if the application code were bypassed. Tests run inside transactions that are rolled back.</p></div>
            <button className="btn ghost" onClick={() => run("rls")} disabled={!!busy}>Run</button>
          </div>
          {rls && (
            <>
              <p><b className={rls.failures === 0 ? "pass" : "failx"}>{rls.checked} insert attempts: {rls.failures} did not behave as expected.</b></p>
              <table className="mx">
                <thead><tr><th className="rowh">Attempt</th>{rls.users.map((u: any) => <th key={u.id}>{u.id}</th>)}</tr></thead>
                <tbody>
                  {rls.attempts.map((a: any) => (
                    <tr key={a.id}>
                      <td className="rowh">{a.label}</td>
                      {rls.users.map((u: any) => {
                        const r = rls.rows.find((x: any) => x.user_id === u.id && x.attempt === a.id);
                        return <td key={u.id} className={`cell ${!r.ok ? "bad" : r.actual === "allowed" ? "yes" : "no"}`} title={`expected ${r.expected}, database ${r.actual}`}>{!r.ok ? "WRONG" : r.actual === "allowed" ? "allowed" : ""}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="small muted">Green means the insert was legitimate and succeeded. Black means it was forged and the database refused it.</p>
            </>
          )}
        </div>

        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div><h3>3. Canary strings</h3><p className="sub">Every restricted document carries a unique marker string. Each account searches for each marker. A marker may only come back to an account that is allowed to read its document.</p></div>
            <button className="btn ghost" onClick={() => run("canary")} disabled={!!busy}>Run</button>
          </div>
          {can && (
            <>
              <p><b className={can.leaks.length === 0 ? "pass" : "failx"}>{can.checks} searches for {can.tokens} markers: {can.leaks.length} leaks.</b></p>
              <div className="row small">{can.users.map((u: any) => <span key={u.id}><Stamp kind={u.role}>{u.id}</Stamp> {can.perUser[u.id].found} found, {can.perUser[u.id].allowed} allowed</span>)}</div>
              {can.leaks.map((l: any, i: number) => <div key={i} className="err">{l.user} received {l.token}</div>)}
            </>
          )}
        </div>
      </div>
    </>
  );
}
