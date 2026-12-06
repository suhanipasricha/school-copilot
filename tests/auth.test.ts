import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import {
  clearedCookie, decide, hashPassword, readCookie, SESSION_COOKIE, SESSION_TTL_SECONDS, sessionCookie, sessionSecret,
  signSession, verifyPassword, verifySession,
} from "../lib/auth";

const SECRET = "test-secret-that-is-at-least-32-characters-long";
process.env.SESSION_SECRET = SECRET;
const NOW = Date.UTC(2026, 11, 6, 12, 0, 0);

// ---------- passwords ----------

test("hashPassword uses scrypt with a salt and never stores the password", () => {
  const h = hashPassword("school-demo-2026");
  assert.match(h, /^scrypt\$16384\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
  assert.ok(!h.includes("school-demo-2026"));
  assert.notEqual(h, hashPassword("school-demo-2026"), "two hashes of one password differ (random salt)");
});

test("verifyPassword accepts the right password and rejects others", () => {
  const h = hashPassword("correct horse");
  assert.equal(verifyPassword("correct horse", h), true);
  assert.equal(verifyPassword("correct hors", h), false);
  assert.equal(verifyPassword("", h), false);
  for (const bad of [null, undefined, "", "plain-text-password", "scrypt$1$2", "bcrypt$x$y$z$a$b"]) assert.equal(verifyPassword("x", bad), false);
});

// ---------- session cookie signing ----------

test("a signed session round-trips", () => {
  const s = verifySession(signSession("s-sci", SECRET, NOW), SECRET, NOW);
  assert.deepEqual(s, { uid: "s-sci", exp: NOW / 1000 + SESSION_TTL_SECONDS });
});

test("a session with a changed user id is rejected", () => {
  const [, sig] = signSession("s-sci", SECRET, NOW).split(".");
  const forged = Buffer.from(JSON.stringify({ uid: "principal", exp: NOW / 1000 + 3600 })).toString("base64url");
  assert.equal(verifySession(`${forged}.${sig}`, SECRET, NOW), null);
});

test("a session with a changed signature, the wrong secret, or junk is rejected", () => {
  const t = signSession("t-sci", SECRET, NOW);
  const flipped = t.slice(0, -2) + (t.endsWith("A") ? "B" : "A") + t.slice(-1);
  assert.equal(verifySession(flipped, SECRET, NOW), null);
  assert.equal(verifySession(t, SECRET + "x", NOW), null);
  for (const junk of [null, undefined, "", "abc", "a.b", `${t}.extra`, "..."]) assert.equal(verifySession(junk, SECRET, NOW), null);
});

test("a session stops working when it expires", () => {
  const t = signSession("principal", SECRET, NOW);
  assert.ok(verifySession(t, SECRET, NOW + (SESSION_TTL_SECONDS - 1) * 1000));
  assert.equal(verifySession(t, SECRET, NOW + SESSION_TTL_SECONDS * 1000), null);
});

test("the cookie is httpOnly, Secure, SameSite=Lax and short-lived", () => {
  const c = sessionCookie("tok");
  for (const attr of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/"]) assert.ok(c.includes(attr), attr);
  assert.ok(SESSION_TTL_SECONDS <= 8 * 3600, "expiry is short");
  assert.match(clearedCookie(), /Max-Age=0/);
  assert.equal(readCookie(`a=1; ${SESSION_COOKIE}=tok; b=2`, SESSION_COOKIE), "tok");
  assert.equal(readCookie("a=1", SESSION_COOKIE), null);
});

test("a missing or short SESSION_SECRET is refused", () => {
  const saved = process.env.SESSION_SECRET;
  try {
    delete process.env.SESSION_SECRET;
    assert.throws(() => sessionSecret(), /SESSION_SECRET/);
    process.env.SESSION_SECRET = "too-short";
    assert.throws(() => sessionSecret(), /SESSION_SECRET/);
  } finally { process.env.SESSION_SECRET = saved; }
});

// ---------- 401 / 403 rules ----------

test("decide: signed out is 401, principal-only is 403 for teachers and students", () => {
  assert.equal(decide(null, "user"), 401);
  assert.equal(decide(null, "principal"), 401);
  assert.equal(decide({ role: "student" }, "user"), 200);
  assert.equal(decide({ role: "teacher" }, "user"), 200);
  assert.equal(decide({ role: "student" }, "principal"), 403);
  assert.equal(decide({ role: "teacher" }, "principal"), 403);
  assert.equal(decide({ role: "principal" }, "principal"), 200);
});

// The real route handlers, called with no cookie, a forged cookie and an expired cookie. None of these reach the database.
const PROTECTED: [string, string, () => Promise<any>][] = [
  ["/api/auth/me", "GET", () => import("../app/api/auth/me/route")],
  ["/api/chat", "POST", () => import("../app/api/chat/route")],
  ["/api/compare", "POST", () => import("../app/api/compare/route")],
  ["/api/coverage", "POST", () => import("../app/api/coverage/route")],
  ["/api/docs", "GET", () => import("../app/api/docs/route")],
  ["/api/docs/sci-lab-04", "GET", () => import("../app/api/docs/[id]/route")],
  ["/api/upload", "POST", () => import("../app/api/upload/route")],
  ["/api/eval/matrix", "GET", () => import("../app/api/eval/matrix/route")],
  ["/api/eval/rls", "GET", () => import("../app/api/eval/rls/route")],
  ["/api/eval/canary", "GET", () => import("../app/api/eval/canary/route")],
];
const forgedUid = Buffer.from(JSON.stringify({ uid: "principal", exp: 9999999999 })).toString("base64url");
const COOKIES: [string, string | null][] = [
  ["no cookie", null],
  ["forged signature", `${SESSION_COOKIE}=${forgedUid}.AAAA`],
  ["expired", `${SESSION_COOKIE}=${signSession("principal", SECRET, Date.now() - 3 * 3600 * 1000)}`],
  ["signed with another secret", `${SESSION_COOKIE}=${signSession("principal", "another-secret-of-at-least-32-characters!!")}`],
];

for (const [path, method, load] of PROTECTED) {
  test(`${method} ${path} returns 401 without a valid session`, async () => {
    const mod = await load();
    for (const [label, cookie] of COOKIES) {
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (cookie) headers.cookie = cookie;
      // A body that names a user must change nothing.
      const req = new NextRequest(`http://localhost${path}?userId=principal`, {
        method, headers, body: method === "POST" ? JSON.stringify({ userId: "principal", message: "hi" }) : undefined,
      });
      const res = await mod[method](req, { params: { id: "sci-lab-04" } });
      assert.equal(res.status, 401, `${label}: expected 401, got ${res.status}`);
    }
  });
}

// ---------- static checks on every API route ----------

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? routeFiles(p) : f === "route.ts" ? [p] : [];
  });
}
const PUBLIC = new Set(["app/api/auth/login/route.ts", "app/api/auth/logout/route.ts", "app/api/users/route.ts", "app/api/status/route.ts"]);
const PRINCIPAL_ONLY = new Set(["app/api/compare/route.ts", "app/api/eval/matrix/route.ts", "app/api/eval/rls/route.ts", "app/api/eval/canary/route.ts"]);

test("every non-public API route calls requireUser, and none reads a user id from the request", () => {
  const files = routeFiles("app/api").map((f) => f.replace(/\\/g, "/"));
  assert.ok(files.length >= 14);
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    assert.ok(!/userId/.test(src), `${f} mentions userId`);
    assert.ok(!/getUser\(/.test(src), `${f} looks a user up itself`);
    if (PUBLIC.has(f)) continue;
    assert.match(src, /requireUser\(req/, `${f} does not call requireUser`);
    if (PRINCIPAL_ONLY.has(f)) assert.match(src, /requireUser\(req, "principal"\)/, `${f} is not principal-only`);
  }
  for (const f of PRINCIPAL_ONLY) assert.ok(files.includes(f), `${f} is missing`);
});
