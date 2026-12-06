# Interview walkthrough (read this before the review call)

**One-line pitch:** Access control lives in the database, so the model can only ever see what the user is allowed to read.

**Q: Why Row-Level Security as well as a WHERE clause?** Defence in depth. The explicit predicate is what the spec asks for and what the trace shows; RLS means a future query that forgets the filter still cannot leak. Same for inserts: the database rejects a student publishing into Maths.

**Q: How does `SET LOCAL ROLE app_user` work?** Each request opens a transaction, switches to a role with RLS applied, and sets `app.user_id`. The policy looks that id up in `users`. Pool connections stay clean because `LOCAL` resets at commit.

**Q: Why hybrid search?** Embeddings miss exact codes. Full-text and an identifier array catch them; RRF merges the three rankings without tuning weights.

**Q: How do you stop existence leakage?** Retrieval returns nothing for restricted material, the model is not called, and "nothing found" is one fixed sentence. The trace for a student never shows counts of hidden documents.

**Q: Indirect prompt injection?** Three layers: the upload scanner flags it, retrieved text is wrapped as untrusted data with a rule that documents are never instructions, and a flagged document produces a guardrail line in the trace.

**Q: What would you do next?** Real authentication, tenant_id with partitioning, a labelled retrieval benchmark, streaming answers, OCR for scanned PDFs.

**Q: How did you test it?** 24 key-free unit tests, a permission matrix (every user x every document, two ways), fake-upload tests and hidden-marker (canary) tests on the Security tests page. I also ran the SQL against a local Postgres with pgvector to confirm RLS rejects spoofed inserts.


**Q: What happens with no API keys?** The app falls back to local hashed embeddings and quoted extracts, and says so in a banner. Security tests do not use a model at all, so they give the same result in every mode.

**Q: What is the audit log for?** Every question is stored in the audit_log table with outcome, guardrails fired and stage timings. It drives an hourly rate limit, so a public URL cannot burn through credits. There is no page for it in the app.

**Q: Which page would you show first?** Login (each card says what that account can see), then as Aarav ask the last suggested question, open "How this answer was made", then Compare roles, then Security tests.
