import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/session";
import { permissionMatrix } from "@/lib/security";
import { fail } from "../../_util";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  try {
    await requireUser(req, "principal");
    return NextResponse.json(await permissionMatrix());
  } catch (e) { return fail(e); }
}
