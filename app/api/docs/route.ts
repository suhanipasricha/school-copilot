import { NextRequest, NextResponse } from "next/server";
import { withUser } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { describeFilter } from "@/lib/policy";
import { fail } from "../_util";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const docs = await withUser(user.id, async (c) => {
      const r = await c.query(
        `select doc_id, max(title) title, max(category) category, max(access_level) access_level, max(department) department,
                max(doc_status) doc_status, max(uploaded_by) uploaded_by, max(created_at) created_at
         from document_chunks group by doc_id order by max(title)`);
      return r.rows;
    });
    return NextResponse.json({ user, filter: describeFilter(user), docs });
  } catch (e) { return fail(e); }
}
