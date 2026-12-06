"use client";
import Link from "next/link";
import React from "react";
import { useSession } from "./Session";

export const ROLE_NAME: Record<string, string> = { principal: "Principal", teacher: "Teacher", student: "Student" };
/** Plain-language version of the access rule (the database enforces the real one). */
export function canSee(u: { role: string; department: string }): string {
  if (u.role === "principal") return "Everything in the school";
  if (u.role === "teacher") return `${u.department} teacher and student material, plus school-wide documents`;
  return `${u.department} student material, plus school-wide documents`;
}
export const LEVEL_LABEL: Record<string, string> = { student: "Students and teachers", teacher: "Teachers only", principal: "Principal only" };
export const ms = (n: number) => (n < 1000 ? `${n} ms` : `${(n / 1000).toFixed(1)} s`);
export const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function Stamp({ kind, children }: { kind: string; children?: React.ReactNode }) {
  return <span className={`stamp ${kind}`}>{children ?? kind}</span>;
}
const OUTCOME: Record<string, [string, string]> = {
  answered: ["ok", "answered"],
  neutral_no_results: ["plain", "nothing found"],
  blocked_escalation: ["deny", "blocked"],
  out_of_scope: ["plain", "off topic"],
};
export function Outcome({ o }: { o: string }) {
  const [kind, label] = OUTCOME[o] ?? ["plain", o.replace(/_/g, " ")];
  return <Stamp kind={kind}>{label}</Stamp>;
}
/** Page-level guard for principal-only tools. The API enforces the same rule with a 403. */
export function PrincipalOnly({ title, children }: { title: string; children: React.ReactNode }) {
  const { user } = useSession();
  if (!user) return <Spinner />;
  if (user.role !== "principal") {
    return <><PageHead title={title} /><div className="card"><Stamp kind="deny">principal only</Stamp><p className="muted" style={{ marginBottom: 0 }}>Only the principal can open this page.</p></div></>;
  }
  return <>{children}</>;
}
export const Spinner = () => <span className="spinner" role="status" aria-label="Loading" />;

export function PageHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="pagehead">
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </header>
  );
}

export function Redacted() {
  return (
    <div className="redacted" aria-hidden="true"><span /><span /><span /></div>
  );
}

type Src = { title: string; doc_id: string };
function inline(s: string, sources: Src[], key: string): React.ReactNode[] {
  return s.split(/(\[[^\]]+\]|\*\*[^*]+\*\*)/g).map((p, i) => {
    if (!p) return null;
    if (p.startsWith("**") && p.endsWith("**")) return <strong key={`${key}${i}`}>{p.slice(2, -2)}</strong>;
    const m = p.match(/^\[([^\]]+)\]$/);
    if (m) {
      const src = sources.find((x) => x.title === m[1]);
      return src ? <Link key={`${key}${i}`} className="cite" href={`/documents/${src.doc_id}`}>{m[1]}</Link> : <span key={`${key}${i}`} className="cite plain">{m[1]}</span>;
    }
    return <span key={`${key}${i}`}>{p}</span>;
  });
}

/** Tiny markdown renderer: paragraphs, lists, tables, bold, and [Title] citation links. */
export function Md({ text, sources = [] }: { text: string; sources?: Src[] }) {
  const lines = text.split("\n");
  const out: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.trim().startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        if (!/^[\s|:-]+$/.test(lines[i])) rows.push(lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
        i++;
      }
      out.push(
        <table key={`t${i}`}>
          <thead><tr>{rows[0].map((c, j) => <th key={j}>{inline(c, sources, `th${j}`)}</th>)}</tr></thead>
          <tbody>{rows.slice(1).map((r, a) => <tr key={a}>{r.map((c, b) => <td key={b}>{inline(c, sources, `td${a}${b}`)}</td>)}</tr>)}</tbody>
        </table>,
      );
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, "")); i++; }
      const li = items.map((t, j) => <li key={j}>{inline(t, sources, `li${j}`)}</li>);
      out.push(ordered ? <ol key={`o${i}`}>{li}</ol> : <ul key={`u${i}`}>{li}</ul>);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !lines[i].trim().startsWith("|") && !/^\s*([-*]|\d+\.)\s+/.test(lines[i])) { para.push(lines[i]); i++; }
    out.push(<p key={`p${i}`}>{inline(para.join(" "), sources, `p${i}`)}</p>);
  }
  return <div className="md">{out}</div>;
}

