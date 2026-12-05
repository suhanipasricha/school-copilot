import { NextResponse } from "next/server";
import { listUsers } from "@/lib/db";
import { fail } from "../_util";
export const dynamic = "force-dynamic";
export async function GET() {
  try { return NextResponse.json({ users: await listUsers() }); } catch (e) { return fail(e); }
}
