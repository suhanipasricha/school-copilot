import { NextResponse } from "next/server";
import { EVAL_CASES } from "@/lib/evals";
export async function GET() {
  return NextResponse.json({ cases: EVAL_CASES.map(({ id, group, name, userId, question }) => ({ id, group, name, userId, question })) });
}
