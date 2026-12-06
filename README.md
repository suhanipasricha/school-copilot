# School Knowledge Copilot

Role-aware, secure multi-user RAG for a school. One Principal, three Teachers (Science, Maths, English) and three Students share **one** Postgres table of documents and embeddings. What each person can retrieve is decided by the database, not by the prompt.

## Pages

| Page | What it shows |
|---|---|
| Login | Email and password. Demo accounts listed with a one-click "Fill in" and the shared demo password |
| Home | What you can see, four main actions, and suggested questions for your account |
| Ask | Chat with sources; click an answer to see how it was made (technical details folded away) |
| Compare roles | One question asked as all seven accounts side by side. Principal only |
| Documents | The documents your account can read, decided by the database |
| Upload | One-click publish with a content check; sample files included (`public/samples/`) |
| Study checklist | Pick some notes: each syllabus topic shows as covered or missing, with "Ask about it" |
| Security tests | Permission matrix, fake-upload tests, hidden markers. No AI model needed. Principal only |
| How it works | Pipeline diagram, schema, RLS policies, decisions, 500-school plan, metrics |

## Run it

1. **Supabase**: create a project, then Database > Extensions > enable `vector`.
2. Copy `.env.example` to `.env.local` and set `DATABASE_URL` (Connect > Direct > **Transaction pooler**, port 6543) and `SESSION_SECRET` (`openssl rand -base64 48`). AI keys are optional.
3. ```bash
   npm install
   npm run db:setup      # drops and recreates the tables
   npm run db:seed       # 7 users (hashed demo password), 21 documents; works with no keys
   npm run dev           # http://localhost:3000
   ```
4. Tests: `npm test` (44 tests, no keys or database needed).
5. Deploy: push to GitHub, import in Vercel, add the same variables (including `SESSION_SECRET`), deploy. Never commit `.env.local`.

**Upgrading a database made before login existed:** run `db/migrations/001_login.sql` once in the Supabase SQL Editor. It adds `email` and `password_hash` to `users` and sets the seven demo accounts. No re-seed needed.

### Signing in

Seven demo accounts share one password, `school-demo-2026` (also shown on the login page; it is public on purpose). Only its scrypt hash is stored. Signing in sets an httpOnly, Secure, SameSite=Lax cookie signed with `SESSION_SECRET` that expires after 2 hours. Every API route reads the user from that cookie and nothing else: signed out gets 401, and a teacher or student calling a principal-only route (Compare roles, Security tests) gets 403. `/login?as=s-sci` opens the login page with that account filled in.

### Keyless mode and full mode

With no keys the app uses local hashed embeddings and quotes the best matching sentences with citations. Access control, guardrails and security tests behave identically. A banner says which mode is active.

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

- All demo accounts share one public password, and there is no lockout after failed attempts or password reset. A real school would use its own identity provider (Google or Microsoft sign-in).
- `Secure` cookies work on `http://localhost` in Chrome and Firefox, but Safari may refuse them; use Chrome for local development.
- Text PDFs only, no OCR.
- Keyless answers are extracts, not written answers.
- The Gemini free tier has low request-per-minute limits, so seeding may pause and retry, and a burst of questions can briefly fall back to quoted extracts. Free-tier data may also be used by Google to improve its products, so keep real student data out of it.
- Filtered HNSW search can return too few rows under very narrow filters; see the design note.
