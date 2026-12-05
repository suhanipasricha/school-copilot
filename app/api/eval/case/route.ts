import { NextRequest, NextResponse } from "next/server";
import { runEvalCase } from "@/lib/evals";
import { fail } from "../../_util";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  try { return NextResponse.json(await runEvalCase((await req.json()).id)); } catch (e) { return fail(e); }
}
