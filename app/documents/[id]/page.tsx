"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, useSession } from "../../components/Session";
import { PageHead, Spinner, Stamp } from "../../components/kit";

export default function DocumentPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState("");
  const [diff, setDiff] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    setD(null); setErr(""); setDiff(null);
    api(`/api/docs/${id}?userId=${user.id}`).then((r) => (r.ok ? setD(r.data) : setErr(r.status === 404 ? "This document is not available to this account." : r.data.error)));
  }, [id, user?.id]);

  async function showDiff(other: any) {
    if (!user || !d) return;
    const [a, b] = other.relation === "older version" ? [other.doc_id, id] : [id, other.doc_id];
    setBusy(true);
    const r = await api(`/api/docs/diff?userId=${user.id}&a=${a}&b=${b}`);
    setBusy(false);
    if (r.ok) setDiff(r.data); else setErr(r.data.error);
  }

  if (!user) return <Spinner />;
  if (err) return <><PageHead title="Document" /><div className="card"><p className="err" style={{ margin: 0 }}>{err}</p><p className="muted small">A document that does not exist and one this account may not read look identical on purpose.</p><Link href="/documents" className="btn ghost sm">Back to documents</Link></div></>;
  if (!d) return <Spinner />;
  const m = d.doc;
  return (
    <>
      <PageHead title={m.title}>{m.category} · uploaded by {m.uploaded_by} ({m.uploader_role})</PageHead>
      <div className="stack">
        <div className="card">
          <div className="row" style={{ gap: 8 }}>
            <Stamp kind={m.access_level}>{`visible to ${m.access_level}`}</Stamp><span className="tag">{m.department}</span>
            {m.doc_status === "outdated" ? <Stamp kind="warn">outdated</Stamp> : <Stamp kind="ok">active</Stamp>}
            {m.flagged && <Stamp kind="deny">instruction-like text flagged</Stamp>}
          </div>
          <div className="row" style={{ marginTop: 10, gap: 6 }}>
            {m.tags.map((t: string) => <span className="tag" key={t}>{t}</span>)}
            {m.identifiers.map((t: string) => <span className="tag mono" key={t}>{t}</span>)}
          </div>
          {d.related.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <div className="small muted" style={{ marginBottom: 4 }}>Version history</div>
              {d.related.map((r: any) => (
                <div className="row" key={r.doc_id} style={{ marginBottom: 4 }}>
                  <span className="muted small" style={{ width: 90 }}>{r.relation}</span>
                  <Link href={`/documents/${r.doc_id}`}>{r.title}</Link>
                  {r.doc_status === "outdated" && <Stamp kind="warn">outdated</Stamp>}
                  <button className="btn ghost sm" onClick={() => showDiff(r)} disabled={busy}>Show changes</button>
                </div>
              ))}
            </div>
          )}
        </div>
        {diff && (
          <div className="card">
            <h3>Changes: {diff.a} to {diff.b}</h3>
            <p className="sub">Red lines were removed, green lines were added. Retrieval prefers the active version.</p>
            <div className="diff">{diff.lines.map((l: any, i: number) => <div key={i} className={l.type}>{l.type === "add" ? "+ " : l.type === "del" ? "- " : "  "}{l.text}</div>)}</div>
          </div>
        )}
        <div className="card">
          <h3>Indexed chunks ({d.chunks.length})</h3>
          <p className="sub">The document exactly as the search index sees it. Each chunk is embedded with its title and heading path.</p>
          {d.chunks.map((c: any) => (
            <div className="chunk" key={c.index}>
              <div className="small muted" style={{ marginBottom: 3 }}>Chunk {c.index + 1}{c.heading ? ` · ${c.heading}` : ""}</div>
              <div style={{ whiteSpace: "pre-wrap" }}>{c.content}</div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
