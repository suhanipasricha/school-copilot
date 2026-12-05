# School Knowledge Copilot

Role-aware, secure multi-user RAG for a school. One Principal, three Teachers (Science, Maths, English) and three Students share **one** Postgres table of documents and embeddings. What each person can retrieve is decided by the database, not by the prompt.

## Pages

| Page | What it shows |
|---|---|
| Overview | Live stats, the six-step request flow, 10 one-click scenarios (normal use and attacks), requirement map |
| Ask | Chat as any account, with a trace beside every answer (stages, filter, scores, guardrails, tokens) |
| Ask as everyone | One question to all seven accounts side by side, with a "who saw what" summary |
| Documents / detail | Library filtered to what the account may see; version history with a line diff |
| Upload | Three-step guardrail (rules, classifier, policy) with a one-click safe alternative |
| Coverage check | Compares a student's notes against the syllabus: covered, thin, missing |
| Security tests | Permission matrix, forged-insert tests, canary strings. No AI model needed |
| Evaluation | 30 cases in 6 groups, downloadable report |
| Audit log | Every question, outcome, stage timings; principal only |
| Architecture | Pipeline diagram, schema, RLS policies, decisions, 500-school plan, metrics |

## Run it

1. **Supabase**: create a project, then Database > Extensions > enable `vector`.
2. Copy `.env.example` to `.env.local` and set `DATABASE_URL` (Connect > Direct > **Transaction pooler**, port 6543). AI keys are optional.
3. ```bash
   npm install
   npm run db:setup      # drops and recreates the tables
   npm run db:seed       # 7 users, 21 documents; works with no keys
   npm run dev           # http://localhost:3000
   ```
4. Tests: `npm test` (25 tests, no keys or database needed).
5. Deploy: push to GitHub, import in Vercel, add the same variables, deploy. Never commit `.env.local`.

### Keyless mode and full mode

With no keys the app uses local hashed embeddings and quotes the best matching sentences with citations. Access control, guardrails, security tests and the audit log behave identically. A banner says which mode is active.

To upgrade, pick one:

| Option | Keys | Cost |
|---|---|---|
| Free | `GEMINI_API_KEY` from aistudio.google.com/apikey: routing, classification, written answers and semantic embeddings | Free tier, rate-limited |
| Paid, best answers | `ANTHROPIC_API_KEY` (answers) and optionally `OPENAI_API_KEY` (embeddings) | A few dollars |

Add the key to `.env.local`, restart `npm run dev`, then run `npm run db:seed` so the index is rebuilt with the new embeddings. If both Anthropic and Gemini keys are set, Anthropic writes the answers; if both OpenAI and Gemini are set, OpenAI makes the embeddings. Gemini models can be changed with `ROUTER_MODEL`, `ANSWER_MODEL` and `GEMINI_EMBEDDING_MODEL`, which matters because Google renames models often. `RATE_LIMIT_PER_HOUR` caps questions per user per hour to protect credits on a public URL.

## How it works

```
account id -> users table (role, department) -> query router
  -> escalation / off-topic short-circuit
  -> embed -> search_chunks(): vector + keyword + exact-code, fused by RRF,
     run as role app_user so Row-Level Security applies on top of an explicit predicate
  -> role-aware prompt, retrieved text fenced as untrusted data
  -> citation check + canary leak check -> trace + audit log
```

See the Architecture page or `docs/DESIGN_NOTE.md` for decisions and the plan for 500 schools.

## Limits

- The account switcher stands in for authentication; production would take the id from a verified session.
- Text PDFs only, no OCR.
- Keyless answers are extracts, not written answers; four answer-quality eval cases need a model.
- The Gemini free tier has low request-per-minute limits, so seeding or a full evaluation run may pause and retry. Free-tier data may also be used by Google to improve its products, so keep real student data out of it.
- Filtered HNSW search can return too few rows under very narrow filters; see the design note.
