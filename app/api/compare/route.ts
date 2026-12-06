import { NextRequest, NextResponse } from "next/server";
import { listUsers } from "@/lib/db";
import { runChat } from "@/lib/chat";
import { requireUser } from "@/lib/session";
import { fail } from "../_util";
export const maxDuration = 60;
export const dynamic = "force-dynamic";
export async function POST(req: NextRequest) {
  try {
    // Principal only: this runs the question under every account's identity to show the access rules side by side.
    await requireUser(req, "principal");
    const { message } = await req.json();
    if (typeof message !== "string" || !message.trim()) return fail(new Error("Message is required"), 400);
    if (message.length > 1000) return fail(new Error("Message is too long (1000 characters max)"), 400);
    const users = await listUsers();
    const results: any[] = new Array(users.length);
    let next = 0;
    const worker = async () => {
      while (next < users.length) {
        const i = next++;
        try { results[i] = { user: users[i], result: await runChat(users[i].id, message.trim(), [], "compare") }; }
        catch (e: any) { results[i] = { user: users[i], error: e.message }; }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    return NextResponse.json({ results });
  } catch (e) { return fail(e); }
}
