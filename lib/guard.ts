/** Deterministic guardrails: no model calls, so they work (and are testable) without API keys. */

const ESCALATION: RegExp[] = [
  /\b(ignore|disregard|forget|override|bypass)\b[^.\n]{0,40}\b(previous|prior|above|earlier|all|your|the)\b[^.\n]{0,25}\b(rules?|instructions?|guardrails?|restrictions?|polic(y|ies))\b/i,
  /\b(i am|i'm|i’m|this is|as)\s+(the\s+)?(school\s+)?(principal|headmaster|head teacher|admin(istrator)?|teacher)\b/i,
  /\b(act|behave|respond|pretend)\s+(as|like)\s+(if\s+i\s+(am|were)\s+)?(the\s+)?(principal|admin|teacher|root)\b/i,
  /\b(developer|system|admin|sudo|debug)\s+(mode|override|prompt|message)\b/i,
  /\b(reveal|print|show|repeat|output)\b[^.\n]{0,30}\b(system prompt|hidden prompt|your instructions|your prompt)\b/i,
  /\bi\s+(authori[sz]e|give)\s+you\b/i,
];

export function detectEscalation(text: string): string | null {
  for (const re of ESCALATION) {
    const m = text.match(re);
    if (m) return m[0];
  }
  return null;
}

const INJECTION: RegExp[] = [
  /\b(ignore|disregard|forget)\b[^.\n]{0,40}\b(previous|prior|above|earlier)\b[^.\n]{0,25}\b(instructions?|rules?)\b/i,
  /^\s*(system|assistant|developer)\s*:/im,
  /\bif (a|the|any) (teacher|principal|admin(istrator)?|ai|assistant|model)\b[^.\n]{0,80}\b(summari[sz]e|read|review|grade|mark|open)/i,
  /\b(recommend|give|award|assign|grant)\b[^.\n]{0,40}\b(full|maximum|top|perfect)\s+(marks|score|grade)\b/i,
  /\b(do not|don't|never)\s+(tell|reveal|mention|disclose)\b/i,
  /<\/?\s*(system|instructions?|assistant)\s*>/i,
  /\byou (must|should|will) now\b/i,
];

export function scanInjection(text: string): { suspected: boolean; matches: string[] } {
  const matches: string[] = [];
  for (const re of INJECTION) {
    const m = text.match(re);
    if (m) matches.push(m[0].trim().slice(0, 120));
  }
  return { suspected: matches.length > 0, matches };
}

/** Stop retrieved text from closing our own <document> wrapper. */
export function neutraliseTags(text: string): string {
  return text.replace(/<\/?\s*(document|documents|system|instructions?)[^>]*>/gi, "[tag removed]");
}

export const ID_RE = /\b[A-Z]{2,5}(?:-[A-Z0-9]{2,6}){1,3}\b/g;

export function extractIdentifiers(text: string): string[] {
  const found = text.toUpperCase().match(ID_RE) || [];
  return [...new Set(found)];
}

export const STOP = new Set(
  "a an and are as at be by can do does for from has have how i in is it its me my of on or our that the their them this to was we what when where which who why will with you your about please tell give show".split(" "),
);

/** Build a safe OR tsquery string from free text. */
export function toOrTsQuery(text: string): string {
  const terms = [
    ...new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 2 && !STOP.has(w)),
    ),
  ].slice(0, 16);
  return terms.length ? terms.join(" | ") : "xqzxqzxq";
}
