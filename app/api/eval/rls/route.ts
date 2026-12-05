import { NextResponse } from "next/server";
import { rlsWriteTests } from "@/lib/security";
import { fail } from "../../_util";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
export async function GET() {
  try { return NextResponse.json(await rlsWriteTests()); } catch (e) { return fail(e); }
}
