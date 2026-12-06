"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, useSession } from "../components/Session";
import { PageHead, Spinner } from "../components/kit";

function ChecklistInner() {
  const { user } = useSession();
  const params = useSearchParams();
  const [docs, setDocs] = useState<any[] | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!user) return;
    setRes(null); setErr(""); setDocs(null);
    api(`/api/docs?userId=${user.id}`).then((r) => {
      if (!r.ok) return setErr(r.data.error || "Could not load documents");
      setDocs(r.data.docs);
      const wanted = params.get("notes");
      setNotes(wanted && r.data.docs.some((d: any) => d.doc_id === wanted) ? wanted : "");
    });
  }, [user?.id, params]);

  if (!user || (!docs && !err)) return <Spinner />;
  const all = docs ?? [];
  // Students check their own notes; teachers and the principal can check any notes they can read.
  const options = all.filter((d) => d.category !== "Syllabus" && (user.role === "student" ? d.uploaded_by === user.id : d.category === "Study Notes"));
  const picked = all.find((d) => d.doc_id === notes);
  const syllabus = picked && all.find((d) => d.category === "Syllabus" && d.department === picked.department && d.doc_status === "active");

  async function run() {
    if (!user || !picked || !syllabus) return;
    setBusy(true); setErr(""); setRes(null);
    const r = await api("/api/coverage", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: user.id, syllabusId: syllabus.doc_id, notesId: picked.doc_id }) });
    setBusy(false);
    if (r.ok) setRes(r.data); else setErr(r.data.error || "Check failed");
  }

  const total = res ? res.covered.length + res.missing.length : 0;
  const ask = (q: string) => `/ask?q=${encodeURIComponent(q)}`;
  return (
    <>
      <PageHead title="Study checklist">Pick some notes. See which syllabus topics they cover and which are still missing.</PageHead>
      <div className="stack" style={{ maxWidth: 760 }}>
        {err && <p className="err">{err}</p>}
        {options.length === 0 ? (
          <div className="card">
            <p style={{ marginTop: 0 }}>You have not uploaded any notes yet.</p>
            <Link className="btn go" href="/upload">Upload your notes</Link>
          </div>
        ) : (
          <div className="card">
            <div className="row" style={{ alignItems: "flex-end" }}>
              <div className="grow">
                <label className="f" htmlFor="notes">{user.role === "student" ? "Your notes" : "Notes"}</label>
                <select id="notes" value={notes} onChange={(e) => { setNotes(e.target.value); setRes(null); }}>
                  <option value="">Choose notes</option>
                  {options.map((d) => <option key={d.doc_id} value={d.doc_id}>{d.title}</option>)}
                </select>
              </div>
              <button className="btn go" disabled={busy || !syllabus} onClick={run}>{busy ? "Checking..." : "Check"}</button>
            </div>
            {picked && <p className="small muted" style={{ margin: "8px 0 0" }}>{syllabus ? <>Compared with <b>{syllabus.title}</b></> : "No syllabus found for this department."}</p>}
          </div>
        )}

        {res && (
          <div className="card">
            <h3>{res.covered.length} of {total} topics covered</h3>
            <div className="progress" style={{ margin: "8px 0 14px" }}><i style={{ width: `${total ? Math.round((res.covered.length / total) * 100) : 0}%` }} /></div>
            <ul className="check">
              {res.covered.map((c: any, i: number) => (
                <li key={`c${i}`} className="yes"><span className="mark">✓</span><span className="grow">{c.topic}{c.evidence && <small>{c.evidence}</small>}</span></li>
              ))}
              {res.missing.map((c: any, i: number) => (
                <li key={`m${i}`} className="no"><span className="mark">○</span><span className="grow">{c.topic}</span><Link className="btn ghost sm" href={ask(`Explain ${c.topic}`)}>Ask about it</Link></li>
              ))}
            </ul>
            {res.incorrect.length > 0 && (
              <>
                <h3 style={{ marginTop: 18 }}>Looks wrong</h3>
                <ul className="check">
                  {res.incorrect.map((c: any, i: number) => <li key={i} className="no"><span className="mark" style={{ color: "var(--deny)" }}>!</span><span className="grow">{c.claim}<small>{c.issue}</small></span></li>)}
                </ul>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export default function ChecklistPage() {
  return <Suspense fallback={<Spinner />}><ChecklistInner /></Suspense>;
}
