import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { rlsWriteTests } from "@/lib/security";
import { fail } from "../../_util";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  try {
    await requireUser(req, "principal");
    return NextResponse.json(await rlsWriteTests());
  } catch (e) { return fail(e); }
}
