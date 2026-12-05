import { NextRequest, NextResponse } from "next/server";
import { getUser } from "@/lib/db";
import { auditView } from "@/lib/audit";
import { fail } from "../_util";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  try {
    const user = await getUser(req.nextUrl.searchParams.get("userId") || "");
    if (!user) return fail(new Error("Unknown user"), 404);
    return NextResponse.json({ scope: user.role === "principal" ? "all" : "own", ...(await auditView(user.id, user.role)) });
  } catch (e) { return fail(e); }
}
