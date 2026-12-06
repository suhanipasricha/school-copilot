"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";

export interface UserRow { id: string; name: string; role: "principal" | "teacher" | "student"; department: string; email?: string }
export interface Status {
  db: boolean; seeded: boolean; answers: "llm" | "extractive"; llmProvider?: string; llmLabel?: string; embeddings?: "openai" | "gemini" | "hash"; embeddingLabel?: string;
  pgvector?: string | null; rls?: boolean; appRole?: boolean; hourlyLimit: number; answerModel?: string | null; routerModel?: string | null; error?: string;
}
interface Ctx { user: UserRow | null; status: Status | null; loading: boolean; refresh: () => Promise<void>; logout: () => Promise<void> }

const SessionCtx = createContext<Ctx | null>(null);
export const useSession = () => useContext(SessionCtx)!;

/** Fetch JSON from our API. A 401 means the session is missing or expired: go to the login page. */
export async function api<T = any>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(url, { credentials: "same-origin", ...init });
  let data: any = {};
  try { data = await res.json(); } catch { /* empty body */ }
  if (res.status === 401 && typeof window !== "undefined" && window.location.pathname !== "/login") {
    window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
  }
  return { ok: res.ok, status: res.status, data };
}

function clearLocalChats() {
  try { Object.keys(localStorage).filter((k) => k.startsWith("sc.")).forEach((k) => localStorage.removeItem(k)); } catch { /* storage unavailable */ }
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserRow | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    // Plain fetch, not api(): being signed out is a normal state here, not a reason to redirect.
    const [me, s] = await Promise.all([
      fetch("/api/auth/me", { credentials: "same-origin" }).then(async (r) => (r.ok ? (await r.json()).user : null)).catch(() => null),
      fetch("/api/status").then((r) => r.json()).catch(() => null),
    ]);
    setUser(me);
    setStatus(s);
    setLoading(false);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
    clearLocalChats();
    setUser(null);
  }, []);

  return <SessionCtx.Provider value={{ user, status, loading, refresh, logout }}>{children}</SessionCtx.Provider>;
}
