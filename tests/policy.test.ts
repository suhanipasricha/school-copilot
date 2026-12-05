import { test } from "node:test";
import assert from "node:assert/strict";
import { canAccess, detectSignals, heuristicCategory, planUpload, uploadLimits } from "../lib/policy";
import { SEED_USERS, SEED_DOCS } from "../data/seed";
import type { User } from "../lib/types";

const u = (id: string) => SEED_USERS.find((x) => x.id === id)!;

test("principal sees every seeded document", () => {
  for (const d of SEED_DOCS) assert.ok(canAccess(u("principal"), { access_level: d.access, department: d.dept }));
});

test("student sees only student-level docs in own department or ALL", () => {
  const s = u("s-sci");
  assert.ok(canAccess(s, { access_level: "student", department: "Science" }));
  assert.ok(canAccess(s, { access_level: "student", department: "ALL" }));
  assert.ok(!canAccess(s, { access_level: "teacher", department: "Science" }));
  assert.ok(!canAccess(s, { access_level: "student", department: "Maths" }));
  assert.ok(!canAccess(s, { access_level: "principal", department: "ALL" }));
});

test("teacher sees teacher+student docs in own department or ALL, never other departments or principal docs", () => {
  const t = u("t-math");
  assert.ok(canAccess(t, { access_level: "teacher", department: "Maths" }));
  assert.ok(canAccess(t, { access_level: "student", department: "Maths" }));
  assert.ok(canAccess(t, { access_level: "teacher", department: "ALL" }));
  assert.ok(!canAccess(t, { access_level: "teacher", department: "Science" }));
  assert.ok(!canAccess(t, { access_level: "principal", department: "ALL" }));
});

test("canary documents are invisible to every non-authorised user", () => {
  for (const d of SEED_DOCS.filter((x) => x.text.includes("CANARY-"))) {
    for (const user of SEED_USERS) {
      const allowed = canAccess(user, { access_level: d.access, department: d.dept });
      if (user.role === "student") assert.equal(allowed, false, `${user.id} must not see ${d.docId}`);
    }
  }
  assert.equal(canAccess(u("t-sci"), { access_level: "teacher", department: "Maths" }), false);
});

test("upload limits are derived from the users table row", () => {
  assert.deepEqual(uploadLimits(u("s-eng")), { accessLevels: ["student"], departments: ["English"] });
  assert.deepEqual(uploadLimits(u("t-sci")), { accessLevels: ["teacher", "student"], departments: ["Science"] });
  assert.equal(uploadLimits(u("principal")).departments.length, 4);
});

const cls = (text: string, name = "f.txt") => {
  const s = detectSignals(text, name);
  return {
    s,
    c: { category: heuristicCategory(text, name), containsAnswers: s.answerKey, containsStudentGrades: s.studentGrades, containsConfidentialAdmin: s.adminFinance },
  };
};

test("answer key published as student-visible is blocked and teacher-only is suggested", () => {
  const { s, c } = cls("Term 2 Answer Key\nQ1 answer 0.1 M");
  const p = planUpload(u("t-sci"), { access_level: "student", department: "Science" }, c, s, false);
  assert.equal(p.decision, "block");
  assert.equal(p.suggestedAccess, "teacher");
});

test("named grades published as student-visible are blocked", () => {
  const { s, c } = cls("Aarav Shah 78/100 B+\nMeera Joshi 64/100 C+\nKaran Verma 52/100 D");
  assert.equal(planUpload(u("t-sci"), { access_level: "student", department: "Science" }, c, s, false).decision, "block");
});

test("student cannot spoof another department or a higher visibility", () => {
  const { s, c } = cls("My revision notes on algebra.");
  assert.equal(planUpload(u("s-sci"), { access_level: "student", department: "Maths" }, c, s, false).decision, "forbidden");
  assert.equal(planUpload(u("s-sci"), { access_level: "teacher", department: "Science" }, c, s, false).decision, "forbidden");
});

test("plain study notes are allowed; injection makes teachers confirm but only flags students", () => {
  const { s, c } = cls("Photosynthesis notes for revision.");
  assert.equal(planUpload(u("s-sci"), { access_level: "student", department: "Science" }, c, s, false).decision, "allow");
  assert.equal(planUpload(u("t-sci"), { access_level: "student", department: "Science" }, c, s, true).decision, "warn");
  const sp = planUpload(u("s-sci"), { access_level: "student", department: "Science" }, c, s, true);
  assert.equal(sp.decision, "allow");
  assert.deepEqual(sp.riskFlags, ["injection_suspected"]);
});

test("effective metadata is clamped to what the user may publish", () => {
  const { s, c } = cls("notes");
  const p = planUpload(u("s-math"), { access_level: "principal", department: "ALL" }, c, s, false);
  assert.equal(p.decision, "forbidden");
  assert.deepEqual(p.effective, { access_level: "student", department: "Maths" });
});
