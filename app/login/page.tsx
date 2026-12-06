"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DEMO_PASSWORD } from "@/data/demo";
import { useSession, type UserRow } from "../components/Session";
import { canSee, Spinner } from "../components/kit";

const GROUPS: [UserRow["role"], string][] = [["principal", "Principal"], ["teacher", "Teachers"], ["student", "Students"]];

function LoginInner() {
  const { user, refresh, logout } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const [accounts, setAccounts] = useState<UserRow[] | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch("/api/users").then((r) => r.json()).then((d) => {
      const list: UserRow[] = d.users ?? [];
      setAccounts(list);
      if (!d.users) setErr(d.error ? "Could not load the demo accounts. Is the database reachable?" : "");
      const pre = list.find((u) => u.id === params.get("as"));
      if (pre?.email) { setEmail(pre.email); setPassword(DEMO_PASSWORD); }
    }).catch(() => setAccounts([]));
  }, [params]);

  function fill(u: UserRow) {
    setEmail(u.email ?? ""); setPassword(DEMO_PASSWORD); setErr("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    const r = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setBusy(false); return setErr(d.error || "Could not sign in."); }
    await refresh();
    const next = params.get("next");
    router.replace(next && next.startsWith("/") && !next.startsWith("//") && next !== "/login" ? next : "/");
  }

  return (
    <div className="login">
      <header>
        <h1>School Copilot</h1>
        <p>Sign in. Each account sees different documents.</p>
      </header>

      {user && (
        <div className="banner info">
          Signed in as <b>{user.name}</b>. <button className="btn ghost sm" onClick={() => router.push("/")}>Continue</button>{" "}
          <button className="btn ghost sm" onClick={() => logout()}>Log out</button>
        </div>
      )}

      <form className="card stack loginform" onSubmit={submit}>
        <div><label className="f" htmlFor="email">Email</label><input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        <div><label className="f" htmlFor="password">Password</label><input id="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
        <div className="row">
          <button className="btn go" disabled={busy || !email || !password}>{busy ? "Signing in..." : "Sign in"}</button>
          {err && <span className="err">{err}</span>}
        </div>
      </form>

      <section className="stack">
        <div>
          <h2 style={{ fontSize: 20 }}>Demo accounts</h2>
          <p className="muted" style={{ margin: "4px 0 0" }}>All seven use the password <code className="pw">{DEMO_PASSWORD}</code>. Click <b>Fill in</b>, then <b>Sign in</b>.</p>
        </div>
        {!accounts && <Spinner />}
        <div className="logingrid">
          {GROUPS.map(([role, label]) => {
            const list = (accounts ?? []).filter((u) => u.role === role);
            if (!list.length) return null;
            return (
              <section key={role}>
                <h2>{label}</h2>
                {list.map((u) => (
                  <div key={u.id} className={`account ${u.role} ${email === u.email ? "picked" : ""}`}>
                    <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                      <span><b>{u.name}</b><span className="dept"> · {u.department === "ALL" ? "Whole school" : u.department}</span></span>
                      <button type="button" className="btn ghost sm" onClick={() => fill(u)}>Fill in</button>
                    </div>
                    <span className="mono small muted">{u.email}</span>
                    <span className="sees">Sees: {canSee(u)}</span>
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense fallback={<Spinner />}><LoginInner /></Suspense>;
}
