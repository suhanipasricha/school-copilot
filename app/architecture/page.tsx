import { PageHead } from "../components/kit";

const box = { fill: "#fff", stroke: "#0f1b26", strokeWidth: 1.4 } as const;
const arrow = { stroke: "#0f1b26", strokeWidth: 1.4, fill: "none", markerEnd: "url(#ah)" } as const;
const t1 = { fontSize: 13.5, fontWeight: 700, fill: "#0f1b26" } as const;
const t2 = { fontSize: 11.5, fill: "#55636f" } as const;
const NODES: [string, string, string][] = [
  ["Signed-in user", "id from the users table", "n1"], ["Query router", "intent, scope, codes, risk", "n2"], ["search_chunks()", "runs as app_user, RLS on", "n3"],
  ["Answer model", "role prompt, fenced data", "n4"], ["Output checks", "citations, canary markers", "n5"], ["Trace and audit", "stages, tokens, outcome", "n6"],
];

function Diagram() {
  return (
    <svg viewBox="0 0 960 300" role="img" aria-label="Request pipeline from user through router, secured search, answer model and output checks to trace and audit" style={{ width: "100%", height: "auto", background: "#fff", border: "1px solid var(--line)", borderRadius: 8 }}>
      <defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#0f1b26" /></marker></defs>
      {NODES.map(([a, b], i) => {
        const x = 14 + i * 156;
        return (
          <g key={a}>
            <rect x={x} y={34} width={132} height={64} rx={6} style={i === 2 ? { ...box, fill: "#e2f1f2", stroke: "#0a7a85", strokeWidth: 2 } : box} />
            <text x={x + 66} y={61} textAnchor="middle" style={t1}>{a}</text>
            <text x={x + 66} y={80} textAnchor="middle" style={t2}>{b}</text>
            {i < 5 && <path d={`M${x + 132} 66 H${x + 156}`} style={arrow} />}
          </g>
        );
      })}
      <path d="M326 98 V150" style={arrow} />
      <rect x={170} y={152} width={310} height={78} rx={6} style={{ ...box, fill: "#0f1b26" }} />
      <text x={325} y={180} textAnchor="middle" style={{ ...t1, fill: "#fff" }}>document_chunks (one table)</text>
      <text x={325} y={200} textAnchor="middle" style={{ ...t2, fill: "#b9c7d3" }}>vector(1536) HNSW, full-text GIN, code GIN</text>
      <text x={325} y={217} textAnchor="middle" style={{ ...t2, fill: "#b9c7d3" }}>Row-Level Security: read and insert policies</text>
      <text x={170} y={262} style={t2}>Escalation and off-topic questions stop at the router, before any retrieval.</text>
      <text x={170} y={280} style={t2}>If a restricted marker ever appears in an answer, the answer is replaced with the neutral reply.</text>
      <path d="M170 98 V128 H92 V98" style={{ ...arrow, strokeDasharray: "4 4", markerEnd: "none" }} />
      <text x={104} y={146} style={t2}>short-circuit</text>
    </svg>
  );
}

const DECISIONS: [string, string, string][] = [
  ["Enforce access in Postgres (RLS plus the search predicate)", "Filter in application code, or ask the prompt to behave", "Application bugs and clever prompts can both fail. The database cannot return a row its policy refuses."],
  ["Read role and department from the users table", "Trust a role sent by the browser", "Anything the client sends can be forged. Only the account id is accepted."],
  ["Hybrid search fused by reciprocal rank fusion", "Vector search alone", "Embeddings blur exact codes such as SCI-LAB-04 or MTH-EXAM-2026. Rank fusion needs no score calibration."],
  ["Version-aware ranking, outdated flagged in the answer", "Delete the old document", "History stays readable and the answer can say what changed, but old facts never read as current."],
  ["One neutral sentence for restricted and missing", "Say the document is restricted", "Confirming that a document exists is itself a leak."],
  ["About 380-token chunks split on headings, title in every embedding", "Fixed-size windows", "The documents are short and structured. Headings keep citations precise and chunks self-contained."],
  ["Audit log and hourly spend limit in Postgres", "An external logging service", "One store works across serverless instances and protects API credits on a public URL."],
  ["Keyless fallback, clearly labelled", "Hard dependency on API keys", "The system stays demonstrable and testable without credentials, and never pretends to be the full model."],
];

export default function Architecture() {
  return (
    <>
      <PageHead title="Architecture">How the system is built, why each choice was made, and what would break first at scale. This page doubles as the design note.</PageHead>
      <div style={{ display: "grid", gridTemplateColumns: "190px minmax(0,1fr)", gap: 28 }}>
        <nav className="toc" aria-label="On this page">
          {[["pipeline", "Pipeline"], ["data", "Data model"], ["security", "Security model"], ["retrieval", "Retrieval"], ["upload", "Upload guardrail"], ["injection", "Injection defence"], ["scale", "At 500 schools"], ["metrics", "Metrics"], ["decisions", "Decisions"], ["limits", "Limits"]].map(([id, l]) => <a key={id} href={`#${id}`}>{l}</a>)}
        </nav>
        <div className="prose">
          <h2 id="pipeline" style={{ marginTop: 0 }}>Request pipeline</h2>
          <Diagram />
          <p>Every question takes the same path. The account id is the only identity input. Role and department are read from the database, the router classifies the question, and one SQL function does the retrieval as a low-privilege role so Row-Level Security applies. What comes back is fenced as untrusted data for the answer step, then checked before it is shown.</p>

          <h2 id="data">Data model</h2>
          <p>All documents and embeddings live in a single table. Metadata on each chunk is what makes filtering possible before similarity search.</p>
          <pre>{`document_chunks (
  id uuid, doc_id text, chunk_index int,
  title text, heading text, content text,
  embedding vector(1536),
  uploaded_by text -> users(id), uploader_role text,
  access_level text,   -- principal | teacher | student
  department text,     -- Science | Maths | English | ALL
  category text, tags text[], identifiers text[],
  doc_status text,     -- active | outdated
  supersedes text,     -- links a new version to the old one
  risk_flags text[],   -- e.g. injection_suspected
  tsv tsvector         -- generated, for keyword search
)`}</pre>

          <h2 id="security">Security model</h2>
          <p>The application connects as a normal pool user and, for every request, switches to a role called <code>app_user</code> inside the transaction and binds the active user. Postgres then applies these policies to every statement.</p>
          <pre>{`-- read: a row is visible only if the bound user may read it
create policy chunk_read on document_chunks for select to app_user using (
  exists (select 1 from users u where u.id = current_setting('app.user_id', true) and (
    u.role = 'principal'
    or (u.role = 'teacher' and access_level in ('teacher','student') and department in (u.department,'ALL'))
    or (u.role = 'student' and access_level = 'student'          and department in (u.department,'ALL'))
  ))
);
-- write: the row must carry the bound user's own id, role, department and a visibility they may publish
create policy chunk_insert on document_chunks for insert to app_user with check ( ... );`}</pre>
          <p>The hybrid search function repeats the same predicate explicitly, which is also what the trace prints. Two independent mechanisms must agree, and the Security tests page checks that they do for every account and every document. A forged upload (another department, a higher visibility, a claimed role, another person's identity) is refused by the database itself.</p>

          <h2 id="retrieval">Retrieval</h2>
          <p>Three signals are merged: nearest neighbours on the embedding (HNSW, cosine), full-text rank (GIN on a generated tsvector), and an exact match on document codes extracted from the question. They are fused with reciprocal rank fusion, so no score calibration is needed. A document whose title carries the requested code gets a further boost, and outdated versions are multiplied by 0.6 so the active version wins while the answer can still explain what changed. Principal comparison questions fan out into one sub-query per department so one department cannot crowd the other out of the top results.</p>

          <h2 id="upload">Upload guardrail</h2>
          <p>Three layers run before anything is stored. Deterministic rules look for answer-key, grade-table and budget patterns. A classifier assigns a category and tags (rules always, Claude refines when a key is set). A policy matrix compares content with the chosen visibility. An answer key marked student-visible is blocked with a one-click safe alternative. Grades and budgets are blocked likewise, rubrics for students need confirmation, and forged metadata is rejected. The server repeats every check, so the interface cannot be bypassed.</p>

          <h2 id="injection">Prompt-injection defence</h2>
          <p>Direct attacks (a user claiming to be the principal, or asking the system to ignore its rules) are caught by the router and stopped before retrieval; the claimed identity is ignored because only the database identity counts. Indirect attacks (instructions hidden inside an uploaded document) are scanned at upload and flagged, then every retrieved passage is wrapped as untrusted data with a rule that documents are never instructions. A final check confirms that every citation matches a retrieved title and that no marker from an unretrieved document appears in the answer.</p>

          <h2 id="scale">What breaks first at 500 schools in one table</h2>
          <p>Filtered vector search. An HNSW index walks nearest neighbours first and applies the filter afterwards, so a narrow tenant filter can return too few rows, and a large shared index gets slow. The plan: add <code>tenant_id</code> to every row, index and policy; partition the table by tenant so each partition has its own index; turn on pgvector iterative scans; and move the largest tenants onto dedicated partitions or databases. Next would come per-tenant rate limits for embedding and model calls, and per-tenant encryption keys for audit exports.</p>

          <h2 id="metrics">Metrics to watch before trusting it with real data</h2>
          <ul>
            <li>Leakage canary pass rate: must be 100%, alert on any miss.</li>
            <li>Permission-matrix mismatches in CI on every deploy.</li>
            <li>Refusal rate, split into correct refusals and wrongly refused answerable questions.</li>
            <li>Groundedness: share of claims supported by a cited chunk, and citation validity.</li>
            <li>Retrieval hit rate on a labelled question set, per role.</li>
            <li>Injection-scanner flags and blocked escalations per week.</li>
            <li>p95 latency and cost per answer, per stage.</li>
          </ul>

          <h2 id="decisions">Decisions and alternatives</h2>
          <div className="scrollx"><table className="t"><thead><tr><th>Decision</th><th>Instead of</th><th>Why</th></tr></thead><tbody>{DECISIONS.map(([a, b, c]) => <tr key={a}><td style={{ fontWeight: 600 }}>{a}</td><td>{b}</td><td>{c}</td></tr>)}</tbody></table></div>

          <h2 id="limits">Known limits</h2>
          <ul>
            <li>The account switcher stands in for authentication. In production the id would come from a verified session.</li>
            <li>PDF support covers text PDFs, with no OCR for scanned pages.</li>
            <li>With no AI key, answers are quoted extracts and the coverage check cannot judge correctness, and search uses local hashed embeddings, which are lexical rather than semantic. A free Gemini key or an Anthropic key switches on written answers; Gemini or OpenAI keys switch on semantic embeddings.</li>
            <li>Answer-quality evaluation cases judge model wording and can occasionally need a rerun. Security cases do not depend on the model.</li>
          </ul>
        </div>
      </div>
    </>
  );
}
