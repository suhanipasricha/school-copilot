"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SessionProvider, useSession } from "./Session";

const NAV: { group: string; items: [string, string][] }[] = [
  { group: "Use it", items: [["/", "Overview"], ["/ask", "Ask"], ["/compare", "Ask as everyone"], ["/documents", "Documents"], ["/upload", "Upload"], ["/coverage", "Coverage check"]] },
  { group: "Verify it", items: [["/security", "Security tests"], ["/evals", "Evaluation"], ["/audit", "Audit log"]] },
  { group: "Understand it", items: [["/architecture", "Architecture"]] },
];

function Frame({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { users, user, setUserId, status } = useSession();
  const led = (ok?: boolean | null) => `led ${ok ? "on" : ok === false ? "off" : ""}`;
  return (
    <div className="app">
      <aside className="rail">
        <Link href="/" className="brand"><b>School Knowledge Copilot</b><span>Access is decided by the database</span></Link>
        <nav className="navgrp" aria-label="Pages" style={{ gap: 12 }}>
          {NAV.map((g) => (
            <div className="navgrp" key={g.group}>
              <small>{g.group}</small>
              {g.items.map(([href, label]) => (
                <Link key={href} href={href} className={`navlink ${path === href || (href !== "/" && path.startsWith(href)) ? "active" : ""}`}>{label}</Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="who" role="group" aria-label="Signed in as">
          <small>Signed in as</small>
          {users.map((u) => (
            <button key={u.id} className="persona" aria-pressed={user?.id === u.id} onClick={() => setUserId(u.id)}>
              <i className={u.role} />
              <span style={{ color: "inherit" }}><b>{u.name}</b><span>{u.role}{u.department !== "ALL" ? `, ${u.department}` : ""}</span></span>
            </button>
          ))}
        </div>
        <div className="railstat" aria-label="System status">
          <div><span className={led(status?.db)} />Database {status?.db ? "connected" : status ? "unreachable" : "checking"}</div>
          <div><span className={led(status?.rls)} />Row-Level Security {status?.rls ? "on" : "off"}</div>
          <div><span className={`led ${status?.answers === "llm" ? "on" : "mid"}`} />Answers: {status?.answers === "llm" ? status.llmLabel : "keyless extract"}</div>
        </div>
      </aside>
      <main className="main">
        {status && !status.db && <div className="banner err"><b>The database is not reachable.</b> Check DATABASE_URL in .env.local (or Vercel environment variables). {status.error}</div>}
        {status?.db && !status.seeded && <div className="banner warn"><b>The database is empty.</b> Run <code>npm run db:setup</code> then <code>npm run db:seed</code>, then refresh.</div>}
        {status?.db && status.seeded && status.answers === "extractive" && (
          <div className="banner info">Running without an AI key, so answers are quoted straight from the retrieved text. Retrieval, access control and every guardrail work the same. Add a free <code>GEMINI_API_KEY</code> (or <code>ANTHROPIC_API_KEY</code>) for full written answers.</div>
        )}
        {children}
      </main>
    </div>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  return <SessionProvider><Frame>{children}</Frame></SessionProvider>;
}
