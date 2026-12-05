import { NextRequest, NextResponse } from "next/server";
import { getUser, withUser } from "@/lib/db";
import { fail } from "../../_util";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const user = await getUser(req.nextUrl.searchParams.get("userId") || "");
    if (!user) return fail(new Error("Unknown user"), 404);
    const out = await withUser(user.id, async (c) => {
      const ch = await c.query(
        `select chunk_index, heading, content, title, category, tags, identifiers, access_level, department, doc_status, uploaded_by,
                uploader_role, supersedes, risk_flags, created_at from document_chunks where doc_id = $1 order by chunk_index`, [params.id]);
      if (!ch.rowCount) return null;
      const head = ch.rows[0];
      const rel = await c.query(
        `select doc_id, max(title) title, max(doc_status) doc_status, max(created_at) created_at from document_chunks
         where doc_id = $2 or supersedes = $1 group by doc_id`, [params.id, head.supersedes || "__none__"]);
      return {
        doc: { doc_id: params.id, title: head.title, category: head.category, tags: head.tags, identifiers: head.identifiers,
               access_level: head.access_level, department: head.department, doc_status: head.doc_status, uploaded_by: head.uploaded_by,
               uploader_role: head.uploader_role, supersedes: head.supersedes, flagged: head.risk_flags.includes("injection_suspected"), created_at: head.created_at },
        chunks: ch.rows.map((r: any) => ({ index: r.chunk_index, heading: r.heading, content: r.content })),
        related: rel.rows.map((r: any) => ({ doc_id: r.doc_id, title: r.title, doc_status: r.doc_status, relation: r.doc_id === head.supersedes ? "older version" : "newer version" })),
      };
    });
    // A document that does not exist and one the user may not read are indistinguishable.
    if (!out) return fail(new Error("Document not found"), 404);
    return NextResponse.json(out);
  } catch (e) { return fail(e); }
}
