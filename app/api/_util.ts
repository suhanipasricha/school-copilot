import { NextResponse } from "next/server";
export const fail = (e: any, status?: number) =>
  NextResponse.json({ error: e?.message ?? String(e) }, { status: status ?? e?.status ?? 500 });
