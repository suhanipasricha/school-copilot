import { extractText, getDocumentProxy } from "unpdf";
import { admin, vec, withUser } from "./db";
import { chunkText } from "./chunk";
import { classify, type Classification } from "./classify";
import { embedWith, getProvider, type EmbedProvider } from "./embed";
import { extractIdentifiers, scanInjection } from "./guard";
import { detectSignals, planUpload, type Signals, type UploadPlan } from "./policy";
import type { Access, Dept, User } from "./types";

export async function readFileText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  const buf = new Uint8Array(await file.arrayBuffer());
  if (name.endsWith(".pdf") || file.type === "application/pdf") {
    const pdf = await getDocumentProxy(buf);
    const { text } = await extractText(pdf, { mergePages: true });
    return Array.isArray(text) ? text.join("\n\n") : text;
  }
  return new TextDecoder().decode(buf);
}

export interface Analysis {
  plan: UploadPlan;
  classification: Classification;
  signals: Signals;
  injectionMatches: string[];
  identifiers: string[];
}

/** Everything that happens before anything is written: rules, classifier, injection scan, upload policy. */
export async function analyseUpload(
  user: User,
  text: string,
  filename: string,
  requested: { access_level: Access; department: Dept },
  useLLM = true,
): Promise<Analysis> {
  const classification = await classify(text, filename, useLLM);
  const signals = detectSignals(text, filename);
  const inj = scanInjection(text);
  const plan = planUpload(user, requested, classification, signals, inj.suspected);
  return { plan, classification, signals, injectionMatches: inj.matches, identifiers: extractIdentifiers(`${filename}\n${text}`) };
}

export interface IngestInput {
  docId: string;
  title: string;
  text: string;
  access_level: Access;
  department: Dept;
  category: string;
  tags: string[];
  riskFlags: string[];
  status?: "active" | "outdated";
  supersedes?: string | null;
}

/** Chunk + embed + insert. When asUser is true the insert runs under RLS: the database re-checks the uploader
 *  identity, role, department and visibility. Seeding passes asUser=false (table owner). */
export async function storeDocument(uploader: User, input: IngestInput, asUser: boolean, provider?: EmbedProvider): Promise<number> {
  const chunks = chunkText(input.text);
  if (!chunks.length) throw new Error("Document has no readable text");
  const identifiers = extractIdentifiers(`${input.title}\n${input.text}`);
  const prov = provider ?? (await getProvider());
  const vectors = await embedWith(prov, chunks.map((c) => `${input.title}${c.heading ? " > " + c.heading : ""}\n${c.content}`));
  const insert = async (q: (sql: string, p: any[]) => Promise<any>) => {
    for (let i = 0; i < chunks.length; i++) {
      await q(
        `insert into document_chunks
           (doc_id, chunk_index, title, heading, content, embedding, uploaded_by, uploader_role, access_level,
            department, category, tags, identifiers, doc_status, supersedes, risk_flags)
         values ($1,$2,$3,$4,$5,$6::vector,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [
          input.docId, i, input.title, chunks[i].heading, chunks[i].content, vec(vectors[i]),
          uploader.id, uploader.role, input.access_level, input.department, input.category,
          input.tags, identifiers, input.status ?? "active", input.supersedes ?? null, input.riskFlags,
        ],
      );
    }
  };
  if (asUser) await withUser(uploader.id, (c) => insert((s, p) => c.query(s, p)));
  else await insert((s, p) => admin(s, p));
  return chunks.length;
}

export const slug = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) + "-" + Math.random().toString(36).slice(2, 6);

/** A teacher/principal may mark an older document they can read as outdated when uploading its replacement. */
export async function markSuperseded(user: User, oldDocId: string): Promise<boolean> {
  if (user.role === "student") return false;
  const visible = await withUser(user.id, async (c) => {
    const r = await c.query("select 1 from document_chunks where doc_id = $1 limit 1", [oldDocId]);
    return (r.rowCount ?? 0) > 0;
  });
  if (!visible) return false;
  await admin("update document_chunks set doc_status = 'outdated' where doc_id = $1", [oldDocId]);
  return true;
}
