"use client";
import { useRouter } from "next/navigation";
import { useSession, type UserRow } from "../components/Session";
import { canSee, Spinner } from "../components/kit";

const GROUPS: [UserRow["role"], string][] = [["principal", "Principal"], ["teacher", "Teachers"], ["student", "Students"]];

export default function LoginPage() {
  const { users, setUserId, status, loading } = useSession();
  const router = useRouter();

  function signIn(id: string) {
    setUserId(id);
    router.push("/");
  }

  return (
    <div className="login">
      <header>
        <h1>School Copilot</h1>
        <p>Choose who you are. Each account sees different documents.</p>
      </header>
      {loading && <Spinner />}
      {!loading && !users.length && (
        <p className="err">Could not load accounts. {status && !status.db ? "The database is not reachable." : "Run npm run db:seed."}</p>
      )}
      <div className="logingrid">
        {GROUPS.map(([role, label]) => {
          const list = users.filter((u) => u.role === role);
          if (!list.length) return null;
          return (
            <section key={role}>
              <h2>{label}</h2>
              {list.map((u) => (
                <button key={u.id} className={`account ${u.role}`} onClick={() => signIn(u.id)}>
                  <b>{u.name}</b>
                  <span className="dept">{u.department === "ALL" ? "Whole school" : u.department}</span>
                  <span className="sees">Sees: {canSee(u)}</span>
                </button>
              ))}
            </section>
          );
        })}
      </div>
      <p className="small muted">Demo accounts, no password needed.</p>
    </div>
  );
}
