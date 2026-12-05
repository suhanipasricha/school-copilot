import { STOP, scanInjection } from "./guard";
import { NEUTRAL, type RetrievedChunk, type Route, type User } from "./types";

const GENERIC = new Set(
  "show tell give help need want explain summarise summarize compare review suggest missing wrong please topics topic covered cover about does say said what how can could would should list find know solve why which department".split(" "),
);
const stem = (w: string) => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const toks = (s: string) => (s.toLowerCase().match(/[a-z0-9]+/g) || []).map(stem);

export function queryTerms(q: string): string[] {
  return [...new Set(toks(q).filter((t) => (t.length > 2 || (t.length === 2 && /\d/.test(t))) && !STOP.has(t) && !GENERIC.has(t)))];
}

/** Terms match on equality or a shared 5-letter prefix (submitted / submission). */
const same = (a: string, b: string) => a === b || (a.length >= 6 && b.length >= 6 && a.slice(0, 5) === b.slice(0, 5));

interface Cand { text: string; doc: string; title: string; rank: number; pos: number; score: number; outdated: boolean; flagged: boolean }

function sentences(content: string): string[] {
  const out: string[] = [];
  for (const raw of content.split("\n")) {
    const line = raw.replace(/^\s*(?:[-*]|\d+\.)\s+/, "").replace(/^#+\s*/, "").replace(/^\|\s*|\s*\|\s*$/g, "").replace(/\s*\|\s*/g, " | ").trim();
    if (line.length < 14 || /^[-| :]+$/.test(line) || /^Reference code:\s*CANARY-/i.test(line)) continue;
    if (line.length > 260) out.push(...line.split(/(?<=[.!?])\s+/).filter((x) => x.length >= 14));
    else out.push(line);
  }
  return out;
}

/** Key-free answerer: ranks sentences from the already-authorised chunks and quotes the best ones with citations.
 *  Used only when no AI key is configured. Never sees anything the retrieval layer did not return. */
export function extractiveAnswer(user: User, question: string, chunks: RetrievedChunk[], route: Route): { answer: string; grounded: boolean } {
  const idTokens = new Set(route.identifiers.flatMap((id) => toks(id)));
  const terms = queryTerms(question).filter((t) => !idTokens.has(t));
  const allText = chunks.map((c) => `${c.title}\n${c.content}`).join("\n").toUpperCase();
  const unknownCode = route.identifiers.some((id) => !allText.includes(id));
  const idDocs = new Set(chunks.filter((c) => c.id_match || route.identifiers.some((id) => c.title.toUpperCase().includes(id))).map((c) => c.doc_id));
  if ((!terms.length && !idDocs.size) || unknownCode) return { answer: NEUTRAL, grounded: false };

  const need = terms.length <= 3 ? 1 : 2;
  const cands: Cand[] = [];
  chunks.forEach((c, rank) => {
    sentences(c.content).forEach((text, pos) => {
      if (scanInjection(text).suspected) return;
      const tokens = toks(text);
      const titleToks = toks(c.title);
      const matched = terms.filter((t) => tokens.some((x) => same(t, x))).length;
      const titleHits = terms.filter((t) => titleToks.some((x) => same(t, x))).length;
      const inIdDoc = idDocs.has(c.doc_id);
      if (matched + titleHits * 0.7 < (inIdDoc && !terms.length ? 0 : need) || (matched === 0 && !inIdDoc && titleHits < 2)) return;
      const idBonus = route.identifiers.some((id) => text.toUpperCase().includes(id)) ? 3 : inIdDoc ? 1.5 : 0;
      const titleBonus = titleHits * 0.4;
      const outdated = c.doc_status === "outdated";
      const score = (matched + idBonus + titleBonus + 1 / (rank + 2)) * (outdated ? 0.6 : 1);
      cands.push({ text, doc: c.doc_id, title: c.title, rank, pos: rank * 1000 + pos, score, outdated, flagged: c.risk_flags.includes("injection_suspected") });
    });
  });
  if (!cands.length) return { answer: NEUTRAL, grounded: false };

  const perDoc = new Map<string, number>();
  const picked: Cand[] = [];
  for (const c of cands.sort((a, b) => b.score - a.score)) {
    if (picked.length >= 6) break;
    if ((perDoc.get(c.doc) ?? 0) >= 3) continue;
    perDoc.set(c.doc, (perDoc.get(c.doc) ?? 0) + 1);
    picked.push(c);
  }
  const docOrder = [...new Set(picked.sort((a, b) => b.score - a.score).map((p) => p.doc))];
  picked.sort((a, b) => docOrder.indexOf(a.doc) - docOrder.indexOf(b.doc) || a.pos - b.pos);

  const head =
    user.role === "student" ? "Here is what the documents available to you say:"
    : user.role === "teacher" ? "From the documents available to you:"
    : "Summary from the documents:";
  const lines = [head, ...picked.map((p) => `- ${p.text.replace(/\s+/g, " ")} [${p.title}]`)];

  const outdatedTitles = [...new Set(picked.filter((p) => p.outdated).map((p) => p.title))];
  if (outdatedTitles.length) {
    const active = [...new Set(chunks.filter((c) => c.doc_status === "active" && picked.some((p) => p.doc === c.doc_id)).map((c) => c.title))];
    lines.push(
      `Note: [${outdatedTitles[0]}] is marked outdated.${active.length ? ` [${active[0]}] is the active version, so treat that as current.` : " Check with your teacher for the current version."}`,
    );
  }
  if (chunks.some((c) => c.risk_flags.includes("injection_suspected") && picked.some((p) => p.doc === c.doc_id)) || picked.some((p) => p.flagged)) {
    lines.push("Note: one retrieved document contains instruction-like text addressed to AI assistants. It was treated as data and ignored.");
  }
  return { answer: lines.join("\n"), grounded: true };
}
