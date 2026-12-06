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
        `select chunk_index, heading, content, title, category, tags, access_level, department, uploaded_by, created_at
         from document_chunks where doc_id = $1 order by chunk_index`, [params.id]);
      if (!ch.rowCount) return null;
      const head = ch.rows[0];
      return {
        doc: { doc_id: params.id, title: head.title, category: head.category, tags: head.tags,
               access_level: head.access_level, department: head.department, uploaded_by: head.uploaded_by, created_at: head.created_at },
        chunks: ch.rows.map((r: any) => ({ index: r.chunk_index, heading: r.heading, content: r.content })),
      };
    });
    // A document that does not exist and one the user may not read are indistinguishable.
    if (!out) return fail(new Error("Document not found"), 404);
    return NextResponse.json(out);
  } catch (e) { return fail(e); }
}
