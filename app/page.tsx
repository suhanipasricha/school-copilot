"use client";
import Link from "next/link";
import { SUGGESTIONS } from "@/data/scenarios";
import { useSession } from "./components/Session";
import { canSee, Spinner } from "./components/kit";

const ACTIONS: [string, string, string][] = [
  ["/ask", "Ask a question", "Answers come with sources"],
  ["/compare", "Compare roles", "One question, every account"],
  ["/upload", "Upload", "Checked before anyone sees it"],
  ["/checklist", "Study checklist", "What your notes still miss"],
];

export default function Home() {
  const { user } = useSession();
  if (!user) return <Spinner />;
  return (
    <div className="stack">
      <header className="pagehead">
        <h1 style={{ fontSize: 36 }}>Hi {user.name.replace(/^Dr\. /, "").split(" ")[0]}.</h1>
        <p>You can see: <b>{canSee(user)}</b>. Nothing else ever reaches your answers.</p>
      </header>

      <div className="actions">
        {ACTIONS.filter(([href]) => href !== "/compare" || user.role === "principal").map(([href, title, sub], i) => (
          <Link key={href} href={href} className={`action ${i === 0 ? "primary" : ""}`}><b>{title}</b><span>{sub}</span></Link>
        ))}
      </div>

      <section className="card">
        <h3>Try asking</h3>
        <div className="row" style={{ marginTop: 10 }}>
          {(SUGGESTIONS[user.id] || []).map((q) => <Link key={q} className="chip" style={{ textDecoration: "none" }} href={`/ask?q=${encodeURIComponent(q)}`}>{q}</Link>)}
        </div>
        {user.role !== "principal" && <p className="small muted" style={{ margin: "12px 0 0" }}>The last one asks for something this account may not see. Try it.</p>}
      </section>
    </div>
  );
}
