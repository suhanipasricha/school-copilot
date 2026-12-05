const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

export type LLMProvider = "anthropic" | "gemini" | "none";

/** Anthropic wins when both keys are set; Gemini (free tier) is used otherwise. */
export const llmProvider = (): LLMProvider =>
  process.env.ANTHROPIC_API_KEY ? "anthropic" : process.env.GEMINI_API_KEY ? "gemini" : "none";
export const hasLLM = () => llmProvider() !== "none";
export const hasOpenAI = () => !!process.env.OPENAI_API_KEY;
export const hasGemini = () => !!process.env.GEMINI_API_KEY;
export const llmLabel = () => (llmProvider() === "anthropic" ? "Claude" : llmProvider() === "gemini" ? "Gemini" : "keyless extract");

/** Model names depend on which provider is active. An override from the environment is used only if it
 *  belongs to the active provider (a leftover "claude-..." name is ignored when Gemini is in use, and the reverse). */
function pick(override: string | undefined, geminiDefault: string, claudeDefault: string): string {
  const gem = llmProvider() === "gemini";
  if (override) {
    const looksGemini = /^(models\/)?gemini/i.test(override);
    if (gem === looksGemini) return override.replace(/^models\//, "");
  }
  return gem ? geminiDefault : claudeDefault;
}

export const MODELS = {
  get router() {
    return pick(process.env.ROUTER_MODEL, "gemini-3.5-flash-lite", "claude-haiku-5-5");
  },
  get answer() {
    return pick(process.env.ANSWER_MODEL, "gemini-3.8-flash", "claude-sonnet-5-5");
  },
  embedding: process.env.EMBEDDING_MODEL || "text-embedding-3-small",
  geminiEmbedding: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001",
};

const GEMINI_BASE = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta";

export interface Msg {
  role: "user" | "assistant";
  content: string;
}
export interface Meter {
  in: number;
  out: number;
}

interface GenOpts {
  model: string;
  system: string;
  messages: Msg[];
  maxTokens?: number;
  temperature?: number;
  meter?: Meter;
  json?: boolean;
  timeoutMs?: number; // per attempt
  budgetMs?: number; // total time allowed across attempts
}

/** Provider-neutral text generation. Kept under the name `claude` so existing call sites need no change. */
export async function claude(opts: GenOpts): Promise<string> {
  return llmProvider() === "gemini" ? geminiGenerate(opts) : anthropicGenerate(opts);
}

/** fetch with a hard per-request timeout, so a slow provider can never hang the whole request. */
async function timedFetch(url: string, init: RequestInit, ms: number): Promise<Response | null> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
  } catch {
    return null; // timeout or network failure
  }
}

async function geminiGenerate(opts: GenOpts): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  // Gemini 3 models may spend part of the output budget on internal reasoning, so leave generous headroom.
  const budget = Math.max((opts.maxTokens ?? 800) * 4, 2048);
  const perTry = opts.timeoutMs ?? 24000;
  const total = opts.budgetMs ?? 30000;
  const t0 = Date.now();
  let thinking = true; // ask for low reasoning effort first; dropped if the model rejects the field
  let lastErr = "no response (timeout)";
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0 && Date.now() - t0 + 2000 + perTry > total) break;
    const res = await timedFetch(
      `${GEMINI_BASE}/models/${encodeURIComponent(opts.model)}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: opts.system }] },
          contents: opts.messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
          generationConfig: {
            maxOutputTokens: budget,
            temperature: opts.temperature ?? 0.2,
            ...(thinking ? { thinkingConfig: { thinkingLevel: "low" } } : {}),
            ...(opts.json ? { responseMimeType: "application/json" } : {}),
          },
        }),
      },
      Math.min(perTry, Math.max(3000, total - (Date.now() - t0))),
    );
    if (!res) { lastErr = "timed out"; continue; }
    if (res.status === 400 && thinking) {
      const body = await res.text();
      if (/thinking/i.test(body)) { thinking = false; attempt--; continue; }
      throw new Error(`Gemini API 400: ${body.slice(0, 300)}`);
    }
    if (res.status === 429 || res.status >= 500) {
      lastErr = `HTTP ${res.status}`;
      await new Promise((r) => setTimeout(r, 1500));
      continue;
    }
    if (!res.ok) throw new Error(`Gemini API ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    if (opts.meter && data.usageMetadata) {
      opts.meter.in += data.usageMetadata.promptTokenCount || 0;
      opts.meter.out += (data.usageMetadata.candidatesTokenCount || 0) + (data.usageMetadata.thoughtsTokenCount || 0);
    }
    const cand = data.candidates?.[0];
    const text = (cand?.content?.parts || []).filter((p: any) => typeof p.text === "string" && !p.thought).map((p: any) => p.text).join("");
    if (!text) throw new Error(`Gemini returned no text (${cand?.finishReason || data.promptFeedback?.blockReason || "unknown"})`);
    return text;
  }
  throw new Error(`Gemini unavailable (${lastErr}). The free tier is rate-limited; try again in a minute.`);
}

async function anthropicGenerate(opts: GenOpts): Promise<string> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY is not set");
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(ANTHROPIC_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: opts.model,
        max_tokens: opts.maxTokens ?? 800,
        temperature: opts.temperature ?? 0.2,
        system: opts.system,
        messages: opts.messages,
      }),
    });
    if (res.status === 429 || res.status >= 500) {
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      continue;
    }
    if (!res.ok) throw new Error(`Anthropic API ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    if (opts.meter && data.usage) {
      opts.meter.in += data.usage.input_tokens || 0;
      opts.meter.out += data.usage.output_tokens || 0;
    }
    return (data.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  }
  throw new Error("Anthropic API unavailable after retries");
}

export async function claudeJson<T>(opts: { model: string; system: string; user: string; maxTokens?: number; meter?: Meter }): Promise<T> {
  const text = await claude({
    model: opts.model,
    system: opts.system + "\nReturn ONLY one valid JSON object. No prose, no code fences.",
    messages: [{ role: "user", content: opts.user }],
    maxTokens: opts.maxTokens ?? 400,
    temperature: 0,
    meter: opts.meter,
    json: true,
    timeoutMs: 9000,
    budgetMs: 10000,
  });
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < 0) throw new Error("Model did not return JSON");
  return JSON.parse(text.slice(start, end + 1)) as T;
}

export async function embedOpenAI(inputs: string[]): Promise<number[][]> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY is not set");
  const out: number[][] = [];
  for (let i = 0; i < inputs.length; i += 64) {
    const batch = inputs.slice(i, i + 64).map((s) => s.slice(0, 8000));
    const res = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: MODELS.embedding, input: batch }),
    });
    if (!res.ok) throw new Error(`OpenAI embeddings ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    for (const d of data.data) out.push(d.embedding);
  }
  return out;
}

function l2(v: number[]): number[] {
  const n = Math.sqrt(v.reduce((a, b) => a + b * b, 0)) || 1;
  return v.map((x) => x / n);
}

/** Gemini embeddings, shortened to 1536 dimensions so they fit the same vector column. Shortened vectors are re-normalised. */
export async function embedGemini(inputs: string[], opts: { budgetMs?: number } = {}): Promise<number[][]> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  const model = MODELS.geminiEmbedding;
  const out: number[][] = [];
  const t0 = Date.now();
  const budget = opts.budgetMs ?? 180000; // seeding may wait out rate limits; live queries pass a short budget
  for (let i = 0; i < inputs.length; i += 20) {
    const batch = inputs.slice(i, i + 20).map((s) => s.slice(0, 8000));
    let data: any = null;
    for (let attempt = 0; attempt < 5 && !data; attempt++) {
      if (attempt > 0 && Date.now() - t0 + 4000 + 8000 > budget) break;
      const res = await timedFetch(`${GEMINI_BASE}/models/${model}:batchEmbedContents`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          requests: batch.map((text) => ({ model: `models/${model}`, content: { parts: [{ text }] }, outputDimensionality: 1536 })),
        }),
      }, Math.min(12000, Math.max(3000, budget - (Date.now() - t0))));
      if (!res || res.status === 429 || res.status >= 500) {
        await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
        continue;
      }
      if (!res.ok) throw new Error(`Gemini embeddings ${res.status}: ${(await res.text()).slice(0, 300)}`);
      data = await res.json();
    }
    if (!data) throw new Error("Gemini embeddings: rate limit hit. Wait a minute and run the command again.");
    for (const e of data.embeddings) out.push(l2(e.values));
  }
  return out;
}
