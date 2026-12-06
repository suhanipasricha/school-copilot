"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, useSession } from "../components/Session";
import { LEVEL_LABEL, PageHead, Spinner, Stamp } from "../components/kit";

export default function DocumentsPage() {
  const { user } = useSession();
  const [docs, setDocs] = useState<any[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    if (!user) return;
    setDocs(null); setErr("");
    api(`/api/docs?userId=${user.id}`).then((r) => (r.ok ? setDocs(r.data.docs) : setErr(r.data.error || "Could not load documents")));
  }, [user?.id]);

  if (!user) return <Spinner />;
  const shown = (docs ?? []).filter((d) => !q || `${d.title} ${d.category} ${d.department}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHead title="Documents">The {docs?.length ?? ""} documents you can see. The database decides this list, not the app.</PageHead>
      {err && <p className="err">{err}</p>}
      {!docs && !err && <Spinner />}
      {docs && (
        <div className="card stack">
          <input type="text" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search documents" />
          <div className="scrollx">
            <table className="t">
              <thead><tr><th>Title</th><th>Type</th><th>Visible to</th><th>Department</th></tr></thead>
              <tbody>
                {shown.map((d) => (
                  <tr key={d.doc_id}>
                    <td><Link href={`/documents/${d.doc_id}`} style={{ fontWeight: 600 }}>{d.title}</Link></td>
                    <td>{d.category}</td>
                    <td><Stamp kind={d.access_level}>{LEVEL_LABEL[d.access_level]}</Stamp></td>
                    <td>{d.department === "ALL" ? "Whole school" : d.department}</td>
                  </tr>
                ))}
                {!shown.length && <tr><td colSpan={4} className="muted">No documents match.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
