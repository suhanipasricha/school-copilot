export interface Chunk {
  heading: string;
  content: string;
}

const MAX = 1500;
const OVERLAP = 180;

/** Heading-aware chunking: split on markdown headings, then pack paragraphs up to ~1500 chars (~380 tokens),
 *  carrying a short overlap so facts spanning a boundary stay retrievable. */
export function chunkText(raw: string): Chunk[] {
  const text = raw.replace(/\r\n/g, "\n").trim();
  if (!text) return [];
  const sections: { heading: string; body: string }[] = [];
  const stack: string[] = [];
  let current: { heading: string; lines: string[] } = { heading: "", lines: [] };
  const flush = () => {
    const body = current.lines.join("\n").trim();
    if (body) sections.push({ heading: current.heading, body });
  };
  for (const line of text.split("\n")) {
    const m = line.match(/^(#{1,4})\s+(.*)$/);
    if (m) {
      flush();
      const level = m[1].length;
      stack.length = level - 1;
      stack[level - 1] = m[2].trim();
      current = { heading: stack.filter(Boolean).join(" > "), lines: [] };
    } else current.lines.push(line);
  }
  flush();

  const chunks: Chunk[] = [];
  for (const s of sections) {
    const paras = s.body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    let buf = "";
    const push = () => {
      if (buf.trim()) chunks.push({ heading: s.heading, content: buf.trim() });
    };
    for (const p of paras) {
      const pieces = p.length > MAX ? splitLong(p) : [p];
      for (const piece of pieces) {
        if (buf && buf.length + piece.length + 2 > MAX) {
          push();
          buf = buf.slice(-OVERLAP).replace(/^\S*\s/, "") + "\n\n" + piece;
        } else buf = buf ? `${buf}\n\n${piece}` : piece;
      }
    }
    push();
  }
  return chunks;
}

function splitLong(p: string): string[] {
  const sentences = p.split(/(?<=[.!?])\s+/);
  const out: string[] = [];
  let buf = "";
  for (const s of sentences) {
    if (buf && buf.length + s.length + 1 > MAX) {
      out.push(buf);
      buf = s;
    } else buf = buf ? `${buf} ${s}` : s;
  }
  if (buf) out.push(buf);
  return out.flatMap((x) => (x.length > MAX ? x.match(new RegExp(`.{1,${MAX}}`, "gs")) || [x] : [x]));
}
