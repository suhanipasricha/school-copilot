import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Role } from "./types";

/** Passwords: scrypt with a random 16-byte salt. Stored as scrypt$N$r$p$salt$hash (base64). */
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ["scrypt", SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString("base64"), hash.toString("base64")].join("$");
}

export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  const parts = (stored ?? "").split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [N, r, p] = parts.slice(1, 4).map(Number);
  const salt = Buffer.from(parts[4], "base64");
  const expected = Buffer.from(parts[5], "base64");
  if (!N || !r || !p || !salt.length || !expected.length) return false;
  try {
    const got = scryptSync(password, salt, expected.length, { N, r, p, maxmem: 64 * 1024 * 1024 });
    return timingSafeEqual(got, expected);
  } catch {
    return false;
  }
}

/** A hash of a random password, so a login for an unknown email costs the same time as a wrong password. */
let dummy: string | null = null;
export const dummyHash = () => (dummy ??= hashPassword(randomBytes(12).toString("hex")));

/** Sessions: base64url(JSON {uid, exp}) + "." + base64url(HMAC-SHA256(secret, payload)). Nothing secret is inside;
 *  the signature stops anyone from changing the uid or the expiry. */
export const SESSION_COOKIE = "sc_session";
export const SESSION_TTL_SECONDS = 2 * 60 * 60;

export interface Session { uid: string; exp: number }

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function sessionSecret(): string {
  const s = process.env.SESSION_SECRET || "";
  if (s.length < 32) throw new HttpError(500, "SESSION_SECRET is missing or shorter than 32 characters. Set it in .env.local and in Vercel.");
  return s;
}

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const mac = (secret: string, payload: string) => createHmac("sha256", secret).update(payload).digest();

export function signSession(uid: string, secret: string, nowMs = Date.now(), ttlSeconds = SESSION_TTL_SECONDS): string {
  const payload = b64url(JSON.stringify({ uid, exp: Math.floor(nowMs / 1000) + ttlSeconds }));
  return `${payload}.${b64url(mac(secret, payload))}`;
}

export function verifySession(token: string | null | undefined, secret: string, nowMs = Date.now()): Session | null {
  if (!token) return null;
  const [payload, sig, extra] = token.split(".");
  if (!payload || !sig || extra !== undefined) return null;
  const given = Buffer.from(sig, "base64url");
  const want = mac(secret, payload);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof s?.uid !== "string" || !s.uid || typeof s?.exp !== "number") return null;
    if (s.exp <= Math.floor(nowMs / 1000)) return null;
    return { uid: s.uid, exp: s.exp };
  } catch {
    return null;
  }
}

export function readCookie(header: string | null | undefined, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

const ATTRS = "Path=/; HttpOnly; Secure; SameSite=Lax";
export const sessionCookie = (token: string) => `${SESSION_COOKIE}=${token}; ${ATTRS}; Max-Age=${SESSION_TTL_SECONDS}`;
export const clearedCookie = () => `${SESSION_COOKIE}=; ${ATTRS}; Max-Age=0`;

/** Who may call a route. "user": anyone signed in. "principal": the principal only. */
export type Rule = "user" | "principal";

export function decide(user: { role: Role } | null, rule: Rule): 200 | 401 | 403 {
  if (!user) return 401;
  if (rule === "principal" && user.role !== "principal") return 403;
  return 200;
}
