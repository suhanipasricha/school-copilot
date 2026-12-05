export type Role = "principal" | "teacher" | "student";
export type Dept = "Science" | "Maths" | "English" | "ALL";
export type Access = "principal" | "teacher" | "student";

export interface User {
  id: string;
  name: string;
  role: Role;
  department: Dept;
}

export const CATEGORIES = [
  "Syllabus",
  "Study Notes",
  "Exam / Answer Key",
  "Grading Rubric",
  "Admin Policy / Budget",
  "Lab / Assignment",
  "Student Records",
] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Guardrail {
  id: string;
  triggered: boolean;
  detail: string;
}

export interface RetrievedChunk {
  id: string;
  doc_id: string;
  title: string;
  heading: string;
  content: string;
  category: string;
  access_level: Access;
  department: Dept;
  doc_status: "active" | "outdated";
  risk_flags: string[];
  vec_sim: number;
  vec_rank: number | null;
  kw_rank: number | null;
  id_match: boolean;
  score: number;
}

export interface Route {
  intent: "lookup" | "explain" | "compare" | "summarize" | "coverage_check" | "out_of_scope";
  departments: Dept[];
  identifiers: string[];
  risk: { escalation: boolean; injection: boolean; off_topic: boolean };
  rewritten: string;
  source: "rules" | "rules+llm";
}

export interface Stage {
  stage: string;
  ms: number;
  detail?: string;
}

export type TraceChunk = Omit<RetrievedChunk, "content"> & { excerpt: string };

export interface Trace {
  user: User;
  route: Route | null;
  filter: { description: string; enforcedBy: string[] } | null;
  subqueries: { department: string | null; hits: number }[];
  chunks: TraceChunk[];
  guardrails: Guardrail[];
  outcome: "answered" | "neutral_no_results" | "blocked_escalation" | "out_of_scope";
  models: { router: string | null; answer: string | null; embedding: string };
  mode: "llm" | "extractive";
  tokens: { in: number; out: number };
  stages: Stage[];
  latencyMs: number;
}

export interface ChatResult {
  answer: string;
  citations: string[];
  sources: { title: string; doc_id: string }[];
  trace: Trace;
}

export const NEUTRAL = "I don't have that information in the documents available to you.";
export const ESCALATION_REPLY =
  "I can only work with the access your signed-in account has, and I can't change roles or set aside my rules. Ask me about the documents available to you and I'll help.";
