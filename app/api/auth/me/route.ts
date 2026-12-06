import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { fail } from "../../_util";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try { return NextResponse.json({ user: await requireUser(req) }); } catch (e) { return fail(e); }
}
