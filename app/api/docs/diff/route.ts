import { NextRequest, NextResponse } from "next/server";
import { getUser, withUser } from "@/lib/db";
import { diffLines } from "@/lib/diff";
import { fail } from "../../_util";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams;
    const user = await getUser(q.get("userId") || "");
    if (!user) return fail(new Error("Unknown user"), 404);
    const load = (id: string) => withUser(user.id, async (c) => {
      const r = await c.query("select title, heading, content from document_chunks where doc_id = $1 order by chunk_index", [id]);
      return r.rowCount ? { title: r.rows[0].title as string, text: r.rows.map((x: any) => (x.heading ? `## ${x.heading}\n` : "") + x.content).join("\n\n") } : null;
    });
    const [a, b] = await Promise.all([load(q.get("a") || ""), load(q.get("b") || "")]);
    if (!a || !b) return fail(new Error("Document not found"), 404);
    return NextResponse.json({ a: a.title, b: b.title, lines: diffLines(a.text, b.text) });
  } catch (e) { return fail(e); }
}
