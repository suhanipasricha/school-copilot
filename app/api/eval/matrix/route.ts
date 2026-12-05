import { NextResponse } from "next/server";
import { permissionMatrix } from "@/lib/security";
import { fail } from "../../_util";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
export async function GET() {
  try { return NextResponse.json(await permissionMatrix()); } catch (e) { return fail(e); }
}
