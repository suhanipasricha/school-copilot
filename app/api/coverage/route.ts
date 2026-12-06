import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { coverageCheck } from "@/lib/coverage";
import { fail } from "../_util";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const { syllabusId, notesId } = await req.json();
    return NextResponse.json(await coverageCheck(user, String(syllabusId), String(notesId)));
  } catch (e) { return fail(e); }
}
