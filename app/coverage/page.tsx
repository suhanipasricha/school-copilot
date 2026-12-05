"use client";
import { useEffect, useState } from "react";
import { api, useSession } from "../components/Session";
import { PageHead, Spinner, Stamp } from "../components/kit";

export default function CoveragePage() {
  const { user } = useSession();
  const [docs, setDocs] = useState<any[]>([]);
  const [syl, setSyl] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!user) return;
    setRes(null); setErr("");
    api(`/api/docs?userId=${user.id}`).then((r) => {
      if (!r.ok) return;
      const list = r.data.docs as any[];
      setDocs(list);
      setSyl(list.find((d) => d.category === "Syllabus" && d.doc_status === "active")?.doc_id ?? "");
      setNotes(list.find((d) => ["Study Notes", "Lab / Assignment"].includes(d.category))?.doc_id ?? "");
    });
  }, [user?.id]);

  async function run() {
    if (!user) return;
    setBusy(true); setErr(""); setRes(null);
    const r = await api("/api/coverage", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: user.id, syllabusId: syl, notesId: notes }) });
    setBusy(false);
    if (r.ok) setRes(r.data); else setErr(r.data.error || "Coverage check failed");
  }

  if (!user) return <Spinner />;
  const pick = (v: string, set: (s: string) => void, filter: (d: any) => boolean, label: string) => (
    <div className="grow"><label className="f">{label}</label>
      <select value={v} onChange={(e) => set(e.target.value)}>{docs.filter(filter).map((d) => <option key={d.doc_id} value={d.doc_id}>{d.title}{d.doc_status === "outdated" ? " (outdated)" : ""}</option>)}</select></div>
  );
  return (
    <>
      <PageHead title="Coverage check">
        Compare a student's notes against the syllabus: what is covered, what is missing, and what is wrong. Teacher and principal only. Both documents are read under your own access, so you can only compare what you may open.
      </PageHead>
      {user.role === "student" ? (
        <div className="card"><Stamp kind="deny">teachers and principal only</Stamp><p className="muted" style={{ marginBottom: 0 }}>Switch to a teacher account in the sidebar to use this tool.</p></div>
      ) : (
        <div className="stack">
          <div className="card stack">
            <div className="row" style={{ alignItems: "flex-end" }}>
              {pick(syl, setSyl, (d) => d.category === "Syllabus", "Syllabus")}
              {pick(notes, setNotes, (d) => d.category !== "Syllabus", "Notes or assignment")}
              <button className="btn go" disabled={busy || !syl || !notes} onClick={run}>{busy ? "Comparing..." : "Check coverage"}</button>
            </div>
            {err && <span className="err">{err}</span>}
          </div>
          {res && (
            <>
              <div className="card"><b>{res.notes}</b> against <b>{res.syllabus}</b> <span className="tag">{res.mode === "llm" ? "AI model" : "keyword match"}</span><p style={{ margin: "6px 0 0" }}>{res.summary}</p></div>
              <div className="grid g3" style={{ alignItems: "start" }}>
                <div className="card"><h3>Covered ({res.covered.length})</h3><div className="stack">{res.covered.map((c: any, i: number) => <div key={i}><b style={{ color: "var(--ok)" }}>{c.topic}</b><div className="small muted">{c.evidence}</div></div>)}{!res.covered.length && <span className="muted small">Nothing matched.</span>}</div></div>
                <div className="card"><h3>Missing ({res.missing.length})</h3><div className="stack">{res.missing.map((c: any, i: number) => <div key={i} style={{ color: "var(--warn)", fontWeight: 600 }}>{c.topic}</div>)}{!res.missing.length && <span className="muted small">Nothing missing.</span>}</div></div>
                <div className="card"><h3>Incorrect ({res.incorrect.length})</h3><div className="stack">{res.incorrect.map((c: any, i: number) => <div key={i}><b style={{ color: "var(--deny)" }}>{c.claim}</b><div className="small muted">{c.issue}</div></div>)}{!res.incorrect.length && <span className="muted small">{res.mode === "keyword" ? "Needs the Claude mode to judge correctness." : "No incorrect claims found."}</span>}</div></div>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
}
