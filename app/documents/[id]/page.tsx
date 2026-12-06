"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, useSession } from "../../components/Session";
import { LEVEL_LABEL, PageHead, Spinner, Stamp } from "../../components/kit";

export default function DocumentPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!user) return;
    setD(null); setErr("");
    api(`/api/docs/${encodeURIComponent(id)}`).then((r) => (r.ok ? setD(r.data) : setErr(r.status === 404 ? "This document is not available to you." : r.data.error)));
  }, [id, user?.id]);

  if (!user) return <Spinner />;
  if (err) return <><PageHead title="Document" /><div className="card"><p className="err" style={{ marginTop: 0 }}>{err}</p><Link href="/documents" className="btn ghost sm">Back to documents</Link></div></>;
  if (!d) return <Spinner />;
  const m = d.doc;
  return (
    <>
      <PageHead title={m.title}>{m.category} · uploaded by {m.uploaded_by}</PageHead>
      <div className="stack">
        <div className="row" style={{ gap: 6 }}>
          <Stamp kind={m.access_level}>{LEVEL_LABEL[m.access_level]}</Stamp>
          <span className="tag">{m.department === "ALL" ? "Whole school" : m.department}</span>
          {m.tags.map((t: string) => <span className="tag" key={t}>{t}</span>)}
          <Link className="btn go sm" href={`/ask?q=${encodeURIComponent(`Summarise ${m.title}`)}`}>Ask about this</Link>
        </div>
        <div className="card">
          {d.chunks.map((c: any, i: number) => (
            <div key={c.index} style={{ marginBottom: 14 }}>
              {c.heading && c.heading !== d.chunks[i - 1]?.heading && <h3 style={{ fontSize: 16 }}>{c.heading}</h3>}
              <div style={{ whiteSpace: "pre-wrap" }}>{c.content}</div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
