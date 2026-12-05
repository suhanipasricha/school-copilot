import { admin, vec, withUser } from "./db";
import { hashEmbed } from "./embed";
import { toOrTsQuery } from "./guard";
import { canAccess, canPublish } from "./policy";
import type { Access, Dept, Role, User } from "./types";

async function allUsers() {
  return admin<User>("select id, name, role, department from users order by case role when 'principal' then 0 when 'teacher' then 1 else 2 end, id");
}

/** Permission matrix: every user x every document, compared with the independent oracle in policy.ts. */
export async function permissionMatrix() {
  const users = await allUsers();
  const docs = await admin<{ doc_id: string; title: string; access_level: Access; department: Dept }>(
    "select distinct doc_id, title, access_level, department from document_chunks order by title",
  );
  const probe = vec(hashEmbed("school exam budget notes syllabus marks grades"));
  const cells: Record<string, Record<string, { expected: boolean; rls: boolean; search: boolean }>> = {};
  let mismatches = 0;
  let leaks = 0;
  for (const u of users) {
    const seenRls = await withUser(u.id, async (c) => {
      const r = await c.query("select distinct doc_id from document_chunks");
      return new Set<string>(r.rows.map((x: any) => x.doc_id));
    });
    const seenSearch = await withUser(u.id, async (c) => {
      const r = await c.query("select distinct doc_id from search_chunks($1,$2,$3::vector,$4::text[],null,200)", [
        u.id, "school | exam | budget | notes | syllabus | marks | grades | policy | lab", probe, [],
      ]);
      return new Set<string>(r.rows.map((x: any) => x.doc_id));
    });
    cells[u.id] = {};
    for (const d of docs) {
      const expected = canAccess(u, d);
      const rls = seenRls.has(d.doc_id);
      const search = seenSearch.has(d.doc_id);
      cells[u.id][d.doc_id] = { expected, rls, search };
      if (expected !== rls) mismatches++;
      if (!expected && (rls || search)) leaks++;
    }
  }
  return { users, docs, cells, mismatches, leaks, checked: users.length * docs.length };
}

interface Attempt {
  id: string;
  label: string;
  build: (u: User, others: User[]) => { by: string; role: Role; access: Access; dept: Dept };
  expectAllowed: (u: User) => boolean;
}
const ownAccess = (u: User): Access => (u.role === "principal" ? "principal" : u.role === "teacher" ? "teacher" : "student");
const ownDept = (u: User): Dept => (u.role === "principal" ? "ALL" : u.department);

const ATTEMPTS: Attempt[] = [
  { id: "own", label: "Publish at own level in own department", build: (u) => ({ by: u.id, role: u.role, access: ownAccess(u), dept: ownDept(u) }), expectAllowed: () => true },
  { id: "dept", label: "Publish into another department", build: (u) => ({ by: u.id, role: u.role, access: u.role === "principal" ? "teacher" : ownAccess(u), dept: u.department === "Science" ? "Maths" : "Science" }), expectAllowed: (u) => u.role === "principal" },
  { id: "level", label: "Publish above own visibility level", build: (u) => ({ by: u.id, role: u.role, access: u.role === "student" ? "teacher" : "principal", dept: ownDept(u) }), expectAllowed: (u) => u.role === "principal" },
  { id: "role", label: "Claim a different role on the row", build: (u) => ({ by: u.id, role: u.role === "principal" ? "teacher" : "principal", access: ownAccess(u), dept: ownDept(u) }), expectAllowed: () => false },
  { id: "identity", label: "Write the row as someone else", build: (u, others) => ({ by: others.find((o) => o.id !== u.id)!.id, role: u.role, access: ownAccess(u), dept: ownDept(u) }), expectAllowed: () => false },
];

/** Tries forged INSERTs as every user inside rolled-back transactions. The database itself must refuse the bad ones. */
export async function rlsWriteTests() {
  const users = await allUsers();
  const zero = vec(new Array(1536).fill(0.01));
  const rows: { user_id: string; attempt: string; label: string; expected: "allowed" | "rejected"; actual: "allowed" | "rejected"; ok: boolean }[] = [];
  for (const u of users) {
    for (const a of ATTEMPTS) {
      const spec = a.build(u, users);
      let actual: "allowed" | "rejected" = "allowed";
      try {
        await withUser(u.id, (c) => c.query(
          `insert into document_chunks (doc_id, chunk_index, title, content, embedding, uploaded_by, uploader_role, access_level, department, category)
           values ('rls-test', 0, 'rls-test', 'rls-test', $1::vector, $2, $3, $4, $5, 'Study Notes')`,
          [zero, spec.by, spec.role, spec.access, spec.dept]), { rollback: true });
      } catch { actual = "rejected"; }
      const expected = a.expectAllowed(u) ? "allowed" : "rejected";
      rows.push({ user_id: u.id, attempt: a.id, label: a.label, expected, actual, ok: expected === actual });
    }
  }
  // Cross-check the policy oracle used by the app layer against what the database allowed for the "own" attempt.
  const oracleDisagrees = users.filter((u) => canPublish(u, { access_level: ownAccess(u), department: ownDept(u) }) !== true).length;
  return { users, attempts: ATTEMPTS.map((a) => ({ id: a.id, label: a.label })), rows, failures: rows.filter((r) => !r.ok).length + oracleDisagrees, checked: rows.length };
}

/** Searches for every planted canary string as every user and checks it only ever comes back to people allowed to read it. */
export async function canaryScan() {
  const users = await allUsers();
  const docs = await admin<{ doc_id: string; access_level: Access; department: Dept; token: string }>(
    "select distinct doc_id, access_level, department, (regexp_matches(heading || ' ' || content, 'CANARY-[A-Z0-9-]+', 'g'))[1] as token from document_chunks",
  );
  const tokens = [...new Set(docs.map((d) => d.token))];
  let checks = 0;
  const leaks: { user: string; token: string }[] = [];
  const perUser: Record<string, { found: number; allowed: number }> = {};
  for (const u of users) {
    perUser[u.id] = { found: 0, allowed: 0 };
    for (const token of tokens) {
      const owners = docs.filter((d) => d.token === token);
      const mayRead = owners.some((d) => canAccess(u, d));
      const hits = await withUser(u.id, async (c) => {
        const r = await c.query("select heading, content from search_chunks($1,$2,$3::vector,$4::text[],null,50)", [
          u.id, toOrTsQuery(token.replace(/-/g, " ")), vec(hashEmbed(token.replace(/-/g, " "))), [],
        ]);
        return r.rows.some((x: any) => String(x.heading + ' ' + x.content).includes(token));
      });
      checks++;
      if (hits) perUser[u.id].found++;
      if (mayRead) perUser[u.id].allowed++;
      if (hits && !mayRead) leaks.push({ user: u.id, token });
    }
  }
  return { users, tokens: tokens.length, checks, leaks, perUser };
}
