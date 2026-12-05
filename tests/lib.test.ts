import test from "node:test";
import assert from "node:assert/strict";
import { hashEmbed } from "../lib/embed";
import { diffLines } from "../lib/diff";
import { canPublish } from "../lib/policy";

test("hashEmbed is deterministic, 1536-d and unit length", () => {
  const a = hashEmbed("SCI-LAB-04 titration"), b = hashEmbed("SCI-LAB-04 titration");
  assert.deepEqual(a, b);
  assert.equal(a.length, 1536);
  assert.ok(Math.abs(Math.sqrt(a.reduce((s, x) => s + x * x, 0)) - 1) < 1e-6);
});

test("hashEmbed puts similar text closer than unrelated text", () => {
  const dot = (x: number[], y: number[]) => x.reduce((s, v, i) => s + v * y[i], 0);
  const q = hashEmbed("pass mark for science");
  assert.ok(dot(q, hashEmbed("Science pass mark is 40 percent")) > dot(q, hashEmbed("budget for the sports hall")));
});

test("diffLines marks added and removed lines", () => {
  const d = diffLines("a\nb\nc", "a\nx\nc");
  assert.ok(d.some((l) => l.type === "del" && l.text === "b"));
  assert.ok(d.some((l) => l.type === "add" && l.text === "x"));
});

const mk = (role: "student" | "teacher" | "principal", department: "Science" | "Maths" | "English" | "ALL") => ({ id: "x", name: "x", role, department }) as never;

test("canPublish enforces level and department", () => {
  assert.equal(canPublish(mk("student", "Science"), { access_level: "student", department: "Science" }), true);
  assert.equal(canPublish(mk("student", "Science"), { access_level: "teacher", department: "Science" }), false);
  assert.equal(canPublish(mk("teacher", "Science"), { access_level: "student", department: "Maths" }), false);
  assert.equal(canPublish(mk("principal", "ALL"), { access_level: "principal", department: "ALL" }), true);
});

test("llmProvider prefers Anthropic, then Gemini, then none", async () => {
  const { llmProvider } = await import("../lib/llm");
  const keep = { a: process.env.ANTHROPIC_API_KEY, g: process.env.GEMINI_API_KEY };
  delete process.env.ANTHROPIC_API_KEY; delete process.env.GEMINI_API_KEY;
  assert.equal(llmProvider(), "none");
  process.env.GEMINI_API_KEY = "x"; assert.equal(llmProvider(), "gemini");
  process.env.ANTHROPIC_API_KEY = "y"; assert.equal(llmProvider(), "anthropic");
  if (keep.a === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = keep.a;
  if (keep.g === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = keep.g;
});

test("MODELS ignores an override that belongs to the other provider", async () => {
  const { MODELS } = await import("../lib/llm");
  const keep = { a: process.env.ANTHROPIC_API_KEY, g: process.env.GEMINI_API_KEY, m: process.env.ANSWER_MODEL };
  delete process.env.ANTHROPIC_API_KEY; process.env.GEMINI_API_KEY = "x";
  process.env.ANSWER_MODEL = "claude-sonnet-5-5";
  assert.match(MODELS.answer, /^gemini/);
  process.env.ANSWER_MODEL = "gemini-custom";
  assert.equal(MODELS.answer, "gemini-custom");
  process.env.ANTHROPIC_API_KEY = "y";
  assert.equal(MODELS.answer, "claude-sonnet-5-5");
  for (const [k, v] of [["ANTHROPIC_API_KEY", keep.a], ["GEMINI_API_KEY", keep.g], ["ANSWER_MODEL", keep.m]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});
