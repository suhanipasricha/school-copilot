"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, useSession } from "../components/Session";
import { PageHead, Spinner, Stamp, when } from "../components/kit";

export default function DocumentsPage() {
  const { user } = useSession();
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!user) return;
    setData(null); setErr("");
    api(`/api/docs?userId=${user.id}`).then((r) => (r.ok ? setData(r.data) : setErr(r.data.error || "Could not load documents")));
  }, [user?.id]);

  const docs: any[] = data?.docs ?? [];
  const cats = useMemo(() => [...new Set(docs.map((d) => d.category))].sort(), [docs]);
  const shown = docs.filter((d) => (!cat || d.category === cat) && (!status || d.doc_status === status) && (!q || `${d.title} ${d.category} ${d.department}`.toLowerCase().includes(q.toLowerCase())));
  if (!user) return <Spinner />;
  return (
    <>
      <PageHead title={`Documents ${user.name.split(" ")[0]} can read`}>
        This list is a plain database query run as {user.name}, so Postgres Row-Level Security decides what appears. Switch accounts and watch it change. Restricted documents are not shown or counted for a student or teacher.
      </PageHead>
      {err && <p className="err">{err}</p>}
      {!data && !err && <Spinner />}
      {data && (
        <div className="card stack">
          <div className="row">
            <input className="grow" type="text" placeholder="Filter by title, category or department" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter documents" />
            <select style={{ width: 200 }} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
            <select style={{ width: 150 }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">Any status</option><option value="active">Active</option><option value="outdated">Outdated</option></select>
          </div>
          <div className="small muted">Filter applied by the database: <code>{data.filter.description}</code></div>
          <div className="scrollx">
            <table className="t">
              <thead><tr><th>Title</th><th>Category</th><th>Visible to</th><th>Department</th><th>Status</th><th>Chunks</th><th>Added</th></tr></thead>
              <tbody>
                {shown.map((d) => (
                  <tr key={d.doc_id}>
                    <td><Link href={`/documents/${d.doc_id}`} style={{ fontWeight: 600 }}>{d.title}</Link></td>
                    <td>{d.category}</td>
                    <td><Stamp kind={d.access_level} /></td>
                    <td>{d.department}</td>
                    <td>{d.doc_status === "outdated" ? <Stamp kind="warn">outdated</Stamp> : <span className="muted">active</span>}{d.flagged && <> <Stamp kind="deny">flagged</Stamp></>}</td>
                    <td className="tabular">{d.chunks}</td>
                    <td className="small muted">{when(d.created_at)}</td>
                  </tr>
                ))}
                {!shown.length && <tr><td colSpan={7} className="muted">No documents match.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="small muted">{shown.length} of {docs.length} readable documents shown.</div>
        </div>
      )}
    </>
  );
}
