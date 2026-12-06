import { decide, HttpError, readCookie, SESSION_COOKIE, sessionSecret, verifySession, type Rule } from "./auth";
import { getUser } from "./db";
import type { User } from "./types";

/** The only way an API route learns who is calling: the signed session cookie, then the users table for the role.
 *  Nothing in the request body or query string can name a user. 401 when signed out, 403 when the role is not enough. */
export async function requireUser(req: Request, rule: Rule = "user"): Promise<User> {
  const session = verifySession(readCookie(req.headers.get("cookie"), SESSION_COOKIE), sessionSecret());
  const user = session ? await getUser(session.uid) : null;
  const verdict = decide(user, rule);
  if (verdict === 401) throw new HttpError(401, "Please sign in.");
  if (verdict === 403) throw new HttpError(403, "Only the principal can use this.");
  return user!;
}
