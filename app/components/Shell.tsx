"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { SessionProvider, useSession } from "./Session";
import { Spinner } from "./kit";

const NAV: [string, string][] = [
  ["/", "Home"],
  ["/ask", "Ask"],
  ["/compare", "Compare roles"],
  ["/documents", "Documents"],
  ["/upload", "Upload"],
  ["/checklist", "Study checklist"],
  ["/security", "Security tests"],
  ["/architecture", "How it works"],
];

function Frame({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { user, signOut, status, loading } = useSession();
  const onLogin = path === "/login";

  useEffect(() => {
    if (!loading && !user && !onLogin) router.replace("/login");
  }, [loading, user, onLogin, router]);

  if (onLogin) return <>{children}</>;
  if (!user) return <div className="main"><Spinner /></div>;

  const led = (ok?: boolean | null) => `led ${ok ? "on" : ok === false ? "off" : ""}`;
  return (
    <div className="app">
      <aside className="rail">
        <Link href="/" className="brand"><b>School Copilot</b><span>Answers only from what you may see</span></Link>
        <nav className="navgrp" aria-label="Pages">
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className={`navlink ${path === href || (href !== "/" && path.startsWith(href)) ? "active" : ""}`}>{label}</Link>
          ))}
        </nav>
        <div className="me">
          <small>Signed in as</small>
          <div className="persona">
            <i className={user.role} />
            <span><b>{user.name}</b><span>{user.role}{user.department !== "ALL" ? `, ${user.department}` : ""}</span></span>
          </div>
          <button className="btn ghost sm onrail" onClick={() => { signOut(); router.push("/login"); }}>Switch account</button>
        </div>
        <div className="railstat" aria-label="System status">
          <div><span className={led(status?.db)} />Database {status?.db ? "connected" : "offline"}</div>
          <div><span className={led(status?.rls)} />Row-Level Security {status?.rls ? "on" : "off"}</div>
          <div><span className={`led ${status?.answers === "llm" ? "on" : "mid"}`} />AI: {status?.answers === "llm" ? status.llmLabel : "off (quotes only)"}</div>
        </div>
      </aside>
      <main className="main">
        {status && !status.db && <div className="banner err"><b>Database not reachable.</b> Check DATABASE_URL.</div>}
        {status?.db && !status.seeded && <div className="banner warn"><b>Database is empty.</b> Run <code>npm run db:setup</code> and <code>npm run db:seed</code>.</div>}
        {children}
      </main>
    </div>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  return <SessionProvider><Frame>{children}</Frame></SessionProvider>;
}
