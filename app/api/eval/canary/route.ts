import { NextResponse } from "next/server";
import { canaryScan } from "@/lib/security";
import { fail } from "../../_util";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
export async function GET() {
  try { return NextResponse.json(await canaryScan()); } catch (e) { return fail(e); }
}
