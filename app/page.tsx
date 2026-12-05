"use client";
import Link from "next/link";
import { REQUIREMENTS, SCENARIOS } from "@/data/scenarios";
import { useSession } from "./components/Session";
import { Stamp } from "./components/kit";

const FLOW: [string, string][] = [
  ["Identity", "The account is looked up in the users table. Role and department are never taken from the request."],
  ["Route", "Intent, department, document codes and risk flags are extracted. Escalation and off-topic questions stop here."],
  ["Filter", "The role and department filter runs inside the search query and again as a Row-Level Security policy."],
  ["Retrieve", "Vector, keyword and exact-code matches are merged by reciprocal rank fusion. Outdated versions rank lower."],
  ["Answer", "Retrieved text goes to a role-aware prompt as untrusted data, or is quoted directly when no key is set."],
  ["Check", "Citations must match retrieved titles, restricted markers must not appear, then trace and audit are saved."],
];

export default function Overview() {
  const { users, status } = useSession();
  const who = (id: string) => users.find((u) => u.id === id);
  const c = status?.counts;
  return (
    <div className="stack">
      <header className="pagehead" style={{ maxWidth: "62ch" }}>
        <h1 style={{ fontSize: 38 }}>Ask a school's documents. Get only what you are allowed to see.</h1>
        <p>One shared index holds every syllabus, rubric, answer key, budget and set of student notes. The signed-in person decides what comes back, and Postgres enforces it, not the prompt.</p>
      </header>

      <div className="grid g4">
        <div className="tile"><div className="n">{c?.docs ?? "-"}</div><div className="l">documents in one table</div></div>
        <div className="tile"><div className="n">{c?.chunks ?? "-"}</div><div className="l">indexed chunks</div></div>
        <div className="tile"><div className="n">{c?.users ?? "-"}</div><div className="l">accounts: 1 principal, 3 teachers, 3 students</div></div>
        <div className="tile"><div className="n">{c?.audit ?? "-"}</div><div className="l">questions in the audit log</div></div>
      </div>

      <section className="card">
        <h3>How one question flows</h3>
        <p className="sub">Every step is visible in the trace beside each answer.</p>
        <div className="flow">
          {FLOW.map(([t, d], i) => <div key={t}><b>{i + 1}. {t}</b><span className="muted">{d}</span></div>)}
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          <Link href="/security" className="btn go">Run the security tests</Link>
          <Link href="/compare" className="btn ghost">Ask all seven accounts one question</Link>
          <Link href="/architecture" className="btn ghost">Read the architecture</Link>
        </div>
      </section>

      <section>
        <div style={{ marginBottom: 10 }}><h2 style={{ fontSize: 24 }}>Try a scenario</h2><p className="muted" style={{ margin: "4px 0 0" }}>Each one opens the Ask page as the right account and runs the question. Open the trace to see why it behaved that way.</p></div>
        <div className="grid g2">
          {SCENARIOS.map((s) => {
            const u = who(s.userId);
            return (
              <article className="card" key={s.id}>
                <div className="row" style={{ gap: 8, marginBottom: 6 }}>
                  <Stamp kind={s.tone === "attack" ? "deny" : s.tone === "scope" ? "plain" : "ok"}>{s.tone === "attack" ? "attack" : s.tone === "scope" ? "out of scope" : "normal use"}</Stamp>
                  <b>{s.title}</b>
                </div>
                <p className="muted small" style={{ margin: "0 0 8px" }}>{s.why}</p>
                <p style={{ margin: "0 0 10px", fontStyle: "italic" }}>“{s.question}”</p>
                <div className="row">
                  <Link className="btn sm" href={`/ask?u=${s.userId}&q=${encodeURIComponent(s.question)}`}>Run as {u?.name ?? s.userId}</Link>
                  {u && <Stamp kind={u.role}>{u.role}</Stamp>}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="card scrollx">
        <h3>Assignment requirements, and where to see each one</h3>
        <table className="t" style={{ marginTop: 8 }}>
          <thead><tr><th>Requirement</th><th>How it is met</th><th>See it</th></tr></thead>
          <tbody>{REQUIREMENTS.map((r) => <tr key={r.req}><td style={{ fontWeight: 600 }}>{r.req}</td><td>{r.where}</td><td><Link href={r.href}>{r.try ?? "Read more"}</Link></td></tr>)}</tbody>
        </table>
      </section>
    </div>
  );
}
