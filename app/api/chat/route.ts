import { NextRequest, NextResponse } from "next/server";
import { runChat } from "@/lib/chat";
import { requireUser } from "@/lib/session";
import { fail } from "../_util";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const { message, history } = await req.json();
    if (typeof message !== "string" || !message.trim()) return fail(new Error("Message is required"), 400);
    if (message.length > 2000) return fail(new Error("Message is too long (2000 characters max)"), 400);
    return NextResponse.json(await runChat(user.id, message.trim(), Array.isArray(history) ? history : []));
  } catch (e) { return fail(e); }
}
