"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { ChatResult } from "@/lib/types";
import { SUGGESTIONS } from "@/data/scenarios";
import { api, useSession } from "../components/Session";
import { Md, ms, Outcome, PageHead, Spinner } from "../components/kit";
import Trace from "../components/Trace";

interface Turn { role: "user" | "assistant"; content: string; result?: ChatResult; error?: boolean }

function AskInner() {
  const { user } = useSession();
  const params = useSearchParams();
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const autoRan = useRef(false);
  const loadedFor = useRef("");

  // Load saved chat once per account. React runs effects twice in development, and a second load
  // would overwrite a question that was sent automatically from a ?q= link.
  useEffect(() => {
    if (!user || loadedFor.current === user.id) return;
    loadedFor.current = user.id;
    try { setTurns(JSON.parse(localStorage.getItem(`sc.chat.${user.id}`) || "[]")); } catch { setTurns([]); }
    setSel(null);
  }, [user?.id]);
  useEffect(() => {
    if (!user) return;
    try { localStorage.setItem(`sc.chat.${user.id}`, JSON.stringify(turns.slice(-16))); } catch { /* quota */ }
  }, [turns, user?.id]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [turns.length, busy]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy || !user) return;
    const history = turns.filter((t) => !t.error).map((t) => ({ role: t.role, content: t.content }));
    setTurns((t) => [...t, { role: "user", content: message }]);
    setInput("");
    setBusy(true);
    const r = await api("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ userId: user.id, message, history }) });
    setBusy(false);
    if (!r.ok) return setTurns((t) => [...t, { role: "assistant", content: r.data.error || `Something went wrong (HTTP ${r.status || "no reply"}${r.status >= 500 || !r.status ? ": the server crashed or timed out; check the Vercel logs" : ""}). Try again.`, error: true }]);
    setTurns((t) => { const n = [...t, { role: "assistant" as const, content: r.data.answer, result: r.data }]; setSel(n.length - 1); return n; });
  }

  useEffect(() => {
    const q = params.get("q");
    if (!q || autoRan.current || !user) return;
    autoRan.current = true;
    router.replace("/ask");
    send(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, user?.id]);

  if (!user) return <Spinner />;
  const selected = sel !== null ? turns[sel]?.result : [...turns].reverse().find((t) => t.result)?.result;
  return (
    <>
      <PageHead title="Ask">Answers use only documents you can see. Click an answer to see how it was made.</PageHead>
      <div className="askgrid">
        <div>
          {turns.length === 0 && (
            <div className="row" style={{ marginBottom: 16 }}>
              {(SUGGESTIONS[user.id] || []).map((s) => <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}
            </div>
          )}
          <div className="thread">
            {turns.map((t, i) =>
              t.role === "user" ? <div className="u-msg" key={i}>{t.content}</div> : (
                <div className={`b-msg ${sel === i ? "sel" : ""}`} key={i} onClick={() => t.result && setSel(i)} style={{ cursor: t.result ? "pointer" : "default" }}>
                  {t.error ? <div className="err">{t.content}</div> : <Md text={t.content} sources={t.result?.sources} />}
                  {t.result && (
                    <div className="foot">
                      <Outcome o={t.result.trace.outcome} />
                      <span>{ms(t.result.trace.latencyMs)}</span>
                    </div>
                  )}
                </div>
              ))}
            {busy && <div className="muted"><Spinner /> Searching your documents...</div>}
            <div ref={end} />
          </div>
          <form className="ask" onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <input type="text" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask anything about your school documents" aria-label="Your question" maxLength={2000} />
            <button className="btn go" disabled={busy || !input.trim()}>Ask</button>
            {turns.length > 0 && <button type="button" className="btn ghost" onClick={() => { setTurns([]); setSel(null); }}>Clear</button>}
          </form>
        </div>
        <aside className="card sidepanel" aria-label="How this answer was made">
          <h3>How this answer was made</h3>
          {selected ? <Trace trace={selected.trace} /> : <p className="muted small">Ask something and the steps show up here.</p>}
        </aside>
      </div>
    </>
  );
}

export default function AskPage() {
  return <Suspense fallback={<Spinner />}><AskInner /></Suspense>;
}
