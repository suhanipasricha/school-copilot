"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";

export interface UserRow { id: string; name: string; role: "principal" | "teacher" | "student"; department: string }
export interface Status {
  db: boolean; seeded: boolean; answers: "llm" | "extractive"; llmProvider?: string; llmLabel?: string; embeddings?: "openai" | "gemini" | "hash"; embeddingLabel?: string;
  pgvector?: string | null; rls?: boolean; appRole?: boolean; hourlyLimit: number; answerModel?: string | null; routerModel?: string | null;
  counts?: { users: number; docs: number; chunks: number; audit: number; used: number }; error?: string;
}
interface Ctx { users: UserRow[]; user: UserRow | null; setUserId: (id: string) => void; signOut: () => void; status: Status | null; reload: () => void; loading: boolean }

const SessionCtx = createContext<Ctx | null>(null);
export const useSession = () => useContext(SessionCtx)!;

export async function api<T = any>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(url, init);
  let data: any = {};
  try { data = await res.json(); } catch { /* empty body */ }
  return { ok: res.ok, status: res.status, data };
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [status, setStatus] = useState<Status | null>(null);
  const [userId, setId] = useState("");
  const [loading, setLoading] = useState(true);

  const reload = useCallback(() => {
    setLoading(true);
    Promise.all([api("/api/status"), api("/api/users")]).then(([s, u]) => {
      setStatus(s.data);
      const list: UserRow[] = u.ok ? u.data.users : [];
      setUsers(list);
      let saved = "";
      try { saved = localStorage.getItem("sc.user") || ""; } catch { /* storage unavailable */ }
      setId(list.find((x) => x.id === saved) ? saved : "");
      setLoading(false);
    });
  }, []);
  useEffect(reload, [reload]);

  const setUserId = useCallback((id: string) => {
    setId(id);
    try { localStorage.setItem("sc.user", id); } catch { /* storage unavailable */ }
  }, []);
  const signOut = useCallback(() => {
    setId("");
    try { localStorage.removeItem("sc.user"); } catch { /* storage unavailable */ }
  }, []);
  const user = users.find((u) => u.id === userId) ?? null;
  return <SessionCtx.Provider value={{ users, user, setUserId, signOut, status, reload, loading }}>{children}</SessionCtx.Provider>;
}
