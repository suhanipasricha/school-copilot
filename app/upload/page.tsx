"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, useSession } from "../components/Session";
import { LEVEL_LABEL, PageHead, Spinner } from "../components/kit";

const MAX_BYTES = 4_000_000; // Vercel rejects request bodies over 4.5 MB

const SAMPLES: [string, string][] = [
  ["Revision notes", "science-revision-notes.md"],
  ["Reading list (PDF)", "english-reading-list.pdf"],
  ["Answer key", "maths-term2-answer-key.txt"],
  ["Student marks", "science-lab-marks.txt"],
];

export default function UploadPage() {
  const { user } = useSession();
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [access, setAccess] = useState("student");
  const [dept, setDept] = useState("Science");
  const [busy, setBusy] = useState(false);
  const [rep, setRep] = useState<any>(null);
  const [done, setDone] = useState<any>(null);
  const [err, setErr] = useState("");

  function reset() {
    setRep(null); setDone(null); setErr(""); setFile(null); setText(""); setTitle(""); setAccess("student");
  }
  useEffect(() => {
    if (!user) return;
    reset();
    setDept(user.department === "ALL" ? "ALL" : user.department);
  }, [user?.id]);

  async function loadSample(name: string) {
    setErr(""); setRep(null);
    const r = await fetch(`/samples/${name}`);
    if (!r.ok) return setErr("Could not load the sample file");
    const blob = await r.blob();
    setFile(new File([blob], name, { type: blob.type }));
    setText(""); setTitle("");
  }

  async function publish(over: { access?: string; confirm?: boolean } = {}) {
    if (!user) return;
    if (file && file.size > MAX_BYTES) return setErr("File is too big (4 MB max).");
    setBusy(true); setErr("");
    const f = new FormData();
    f.set("userId", user.id); if (file) f.set("file", file);
    f.set("text", text); f.set("title", title); f.set("mode", "publish");
    f.set("access_level", over.access ?? access); f.set("department", dept);
    if (over.confirm) f.set("confirm", "true");
    if (over.access) setAccess(over.access);
    const r = await api("/api/upload", { method: "POST", body: f });
    setBusy(false);
    if (!r.data?.decision) return setErr(r.data?.error || `Upload failed (HTTP ${r.status}).`);
    if (r.data.stored) { setDone(r.data); setRep(null); } else setRep(r.data);
  }

  if (!user) return <Spinner />;
  const levels = user.role === "principal" ? ["student", "teacher", "principal"] : user.role === "teacher" ? ["student", "teacher"] : ["student"];
  const d = rep?.decision as string | undefined;
  const where = (x: any) => `${LEVEL_LABEL[x.access_level]}${x.department === "ALL" ? ", whole school" : `, ${x.department}`}`;

  if (done) {
    return (
      <>
        <PageHead title="Upload" />
        <div className="verdict allow">
          <h3>Published</h3>
          <p style={{ margin: "0 0 4px" }}><b>{done.title}</b> is now visible to: {where(done.effective)}.</p>
          <p className="small muted" style={{ margin: "0 0 10px" }}>Filed as {done.category}.</p>
          <div className="row">
            <Link className="btn go" href={`/ask?q=${encodeURIComponent(`Summarise ${done.title}`)}`}>Ask about it</Link>
            {done.category === "Study Notes" && <Link className="btn ghost" href={`/checklist?notes=${done.docId}`}>Check against the syllabus</Link>}
            <Link className="btn ghost" href={`/documents/${done.docId}`}>Open it</Link>
            <button className="btn ghost" onClick={reset}>Upload another</button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHead title="Upload">We read it first, so private material can't reach the wrong people.</PageHead>
      <div className="card stack" style={{ maxWidth: 720 }}>
        <div>
          <label className="f">No file handy? Try a sample</label>
          <div className="row">{SAMPLES.map(([label, name]) => <button key={name} className={`chip ${file?.name === name ? "on" : ""}`} onClick={() => loadSample(name)}>{label}</button>)}</div>
        </div>
        <div>
          <label className="f" htmlFor="file">File (.txt, .md or .pdf)</label>
          {file ? (
            <div className="row"><span className="tag mono">{file.name}</span><button className="btn ghost sm" onClick={() => { setFile(null); setRep(null); }}>Remove</button></div>
          ) : (
            <input id="file" type="file" accept=".txt,.md,.markdown,.pdf" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRep(null); }} />
          )}
        </div>
        {!file && <div><label className="f" htmlFor="text">Or paste text</label><textarea id="text" value={text} onChange={(e) => { setText(e.target.value); setRep(null); }} /></div>}
        <div><label className="f" htmlFor="title">Title (optional)</label><input id="title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={file ? file.name.replace(/\.[^.]+$/, "") : ""} /></div>
        <div className="row" style={{ alignItems: "flex-end", gap: 18 }}>
          <div>
            <label className="f">Who can see it?</label>
            <div className="seg" role="group">
              {levels.map((l) => <button key={l} aria-pressed={access === l} onClick={() => { setAccess(l); setRep(null); }}>{LEVEL_LABEL[l]}</button>)}
            </div>
          </div>
          <div>
            <label className="f" htmlFor="dept">Department</label>
            {user.role === "principal" ? (
              <select id="dept" value={dept} onChange={(e) => { setDept(e.target.value); setRep(null); }} style={{ width: 170 }}>
                {["ALL", "Science", "Maths", "English"].map((x) => <option key={x} value={x}>{x === "ALL" ? "Whole school" : x}</option>)}
              </select>
            ) : <div style={{ padding: "7px 0" }}>{user.department}</div>}
          </div>
        </div>
        <div className="row">
          <button className="btn go" disabled={busy || !(file || text.trim())} onClick={() => publish()}>{busy ? "Checking..." : "Publish"}</button>
          {err && <span className="err">{err}</span>}
        </div>
      </div>

      {rep && (
        <div className={`verdict ${d}`} style={{ maxWidth: 720, marginTop: 16 }}>
          <h3>{d === "warn" ? "Please confirm" : "Not published"}</h3>
          <ul>{rep.reasons.map((r: string, i: number) => <li key={i}>{r}</li>)}</ul>
          <p className="small muted" style={{ margin: "0 0 10px" }}>Detected type: {rep.category}</p>
          <div className="row">
            {d === "warn" && <><button className="btn go" disabled={busy} onClick={() => publish({ confirm: true })}>Publish anyway</button><button className="btn ghost" onClick={() => setRep(null)}>Cancel</button></>}
            {d === "block" && rep.suggestedAccess && <button className="btn go" disabled={busy} onClick={() => publish({ access: rep.suggestedAccess })}>Publish as {LEVEL_LABEL[rep.suggestedAccess].toLowerCase()} instead</button>}
          </div>
        </div>
      )}
    </>
  );
}
