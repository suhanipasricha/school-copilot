import { NextRequest, NextResponse } from "next/server";
import { getUser } from "@/lib/db";
import { coverageCheck } from "@/lib/coverage";
import { fail } from "../_util";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  try {
    const { userId, syllabusId, notesId } = await req.json();
    const user = await getUser(String(userId || ""));
    if (!user) return fail(new Error("Unknown user"), 404);
    return NextResponse.json(await coverageCheck(user, String(syllabusId), String(notesId)));
  } catch (e) { return fail(e); }
}
