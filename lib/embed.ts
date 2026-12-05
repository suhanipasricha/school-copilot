import { admin } from "./db";
import { embedGemini, embedOpenAI, hasGemini, hasOpenAI } from "./llm";
import { STOP } from "./guard";

export type EmbedProvider = "openai" | "gemini" | "hash";
const DIM = 1536;

function fnv(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

const stem = (w: string) => (w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);

/** Deterministic, key-free embedding: signed feature hashing of unigrams, bigrams and document codes into 1536 dims.
 *  Lexical rather than semantic, but it lets the whole system run (and be tested) with no external service. */
export function hashEmbed(text: string): number[] {
  const v = new Array(DIM).fill(0);
  const lower = text.toLowerCase();
  const codes = lower.match(/[a-z]{2,5}(?:-[a-z0-9]{2,6}){1,3}/g) || [];
  const words = (lower.match(/[a-z0-9]+/g) || []).map(stem).filter((w) => (w.length > 2 || (w.length === 2 && /\d/.test(w))) && !STOP.has(w));
  const counts = new Map<string, number>();
  const add = (tok: string, w: number) => counts.set(tok, (counts.get(tok) || 0) + w);
  for (const w of words) add(w, 1);
  for (let i = 0; i < words.length - 1; i++) add(`${words[i]}_${words[i + 1]}`, 0.6);
  for (const c of codes) add(`code:${c}`, 2);
  for (const [tok, c] of counts) {
    const idx = fnv(tok) % DIM;
    const sign = fnv(tok + "#") & 1 ? 1 : -1;
    v[idx] += sign * (1 + Math.log(c));
  }
  const norm = Math.sqrt(v.reduce((a, b) => a + b * b, 0)) || 1;
  return v.map((x) => +(x / norm).toFixed(6));
}

let cache: { v: EmbedProvider; at: number } | null = null;

/** Which provider built the stored index. Queries must use the same one. */
export async function getProvider(): Promise<EmbedProvider> {
  if (cache && Date.now() - cache.at < 20_000) return cache.v;
  let v: EmbedProvider = hasOpenAI() ? "openai" : hasGemini() ? "gemini" : "hash";
  try {
    const rows = await admin<{ value: string }>("select value from app_meta where key = 'embedding_provider'");
    if (rows[0]) v = rows[0].value === "openai" ? "openai" : rows[0].value === "gemini" ? "gemini" : "hash";
  } catch { /* table may not exist yet */ }
  cache = { v, at: Date.now() };
  return v;
}

export function resetProviderCache() {
  cache = null;
}

export async function embedWith(provider: EmbedProvider, texts: string[], opts: { budgetMs?: number } = {}): Promise<number[][]> {
  if (provider === "openai") {
    if (!hasOpenAI()) throw new Error("This database was indexed with OpenAI embeddings, but OPENAI_API_KEY is not set on this server.");
    return embedOpenAI(texts);
  }
  if (provider === "gemini") {
    if (!hasGemini()) throw new Error("This database was indexed with Gemini embeddings, but GEMINI_API_KEY is not set on this server.");
    return embedGemini(texts, opts);
  }
  return texts.map(hashEmbed);
}

export const providerLabel = (p: EmbedProvider) =>
  p === "openai" ? "OpenAI text-embedding-3-small" : p === "gemini" ? "Gemini embedding (1536-d)" : "Local hashed embeddings (no key)";
