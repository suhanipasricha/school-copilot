import { NextRequest, NextResponse } from "next/server";
import { admin } from "@/lib/db";
import { dummyHash, sessionCookie, sessionSecret, signSession, verifyPassword } from "@/lib/auth";
import { fail } from "../../_util";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password || email.length > 200 || password.length > 200) return fail(new Error("Enter your email and password."), 400);
    const secret = sessionSecret();
    const [row] = await admin<{ id: string; name: string; role: string; department: string; password_hash: string | null }>(
      "select id, name, role, department, password_hash from users where lower(email) = $1", [email]);
    // Always run one scrypt check, so an unknown email and a wrong password take the same time and get the same reply.
    const ok = verifyPassword(password, row?.password_hash ?? dummyHash()) && !!row?.password_hash;
    if (!row || !ok) return fail(new Error("Email or password is incorrect."), 401);
    const res = NextResponse.json({ user: { id: row.id, name: row.name, role: row.role, department: row.department } });
    res.headers.append("Set-Cookie", sessionCookie(signSession(row.id, secret)));
    return res;
  } catch (e) { return fail(e); }
}
