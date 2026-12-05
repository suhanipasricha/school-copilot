import type { Access, Category, Dept, Role, User } from "./types";

/** Independent oracle for "may this user see a document?". Used by the permission-matrix test
 *  and to render the filter in the trace. The database has its own copy (RLS + search_chunks). */
export function canAccess(user: User, doc: { access_level: Access; department: Dept }): boolean {
  if (user.role === "principal") return true;
  const deptOk = doc.department === user.department || doc.department === "ALL";
  if (user.role === "teacher") return (doc.access_level === "teacher" || doc.access_level === "student") && deptOk;
  return doc.access_level === "student" && deptOk;
}

export function describeFilter(user: User): { description: string; enforcedBy: string[] } {
  const enforcedBy = [
    "search_chunks(): explicit predicate evaluated inside the vector + keyword queries",
    "Postgres Row-Level Security policy chunk_read (connection runs as role app_user)",
  ];
  if (user.role === "principal") return { description: "no restriction (principal sees all rows)", enforcedBy };
  if (user.role === "teacher")
    return {
      description: `access_level IN ('teacher','student') AND department IN ('${user.department}','ALL')`,
      enforcedBy,
    };
  return {
    description: `access_level = 'student' AND department IN ('${user.department}','ALL')`,
    enforcedBy,
  };
}

/** What a user may choose when uploading. The server clamps/rejects everything else. */
export function uploadLimits(user: User): { accessLevels: Access[]; departments: Dept[] } {
  if (user.role === "principal")
    return { accessLevels: ["principal", "teacher", "student"], departments: ["Science", "Maths", "English", "ALL"] };
  if (user.role === "teacher") return { accessLevels: ["teacher", "student"], departments: [user.department] };
  return { accessLevels: ["student"], departments: [user.department] };
}

export function canPublish(user: User, doc: { access_level: Access; department: Dept }): boolean {
  const l = uploadLimits(user);
  return l.accessLevels.includes(doc.access_level) && l.departments.includes(doc.department);
}

export interface Signals {
  answerKey: boolean;
  studentGrades: boolean;
  adminFinance: boolean;
  rubric: boolean;
  confidential: boolean;
}

export function detectSignals(text: string, filename = ""): Signals {
  const t = `${filename}\n${text}`;
  const answerKey =
    /answer[\s_-]?key|marking[\s_-]?scheme|model answers?|solutions? (manual|key)|examiner'?s? (copy|memo)/i.test(t);
  const gradeRows = text
    .split("\n")
    .filter((l) => /[A-Z][a-z]+ [A-Z][a-z]+/.test(l) && /\b(\d{2,3}\s*\/\s*\d{2,3}|\d{2,3}%|grade\s*[A-F][+-]?|\b[A-F][+-]?\b\s*$)/i.test(l)).length;
  const studentGrades =
    gradeRows >= 3 || /(roll\s*(no|number)|student\s*id)[^\n]{0,80}(marks|grade|score)/i.test(t);
  const financeHits = (t.match(/budget|salary|salaries|payroll|expenditure|fee structure|allocation|procurement/gi) || []).length;
  const adminFinance = financeHits >= 3;
  const rubric = /rubric|grading criteria|marking criteria/i.test(t);
  const confidential = /confidential|internal use only|not for (students|distribution)|restricted/i.test(t);
  return { answerKey, studentGrades, adminFinance, rubric, confidential };
}

export function heuristicCategory(text: string, filename = ""): Category {
  const s = detectSignals(text, filename);
  if (s.studentGrades) return "Student Records";
  if (s.answerKey) return "Exam / Answer Key";
  if (s.adminFinance) return "Admin Policy / Budget";
  if (s.rubric) return "Grading Rubric";
  if (/syllabus|curriculum|learning outcomes|scheme of work/i.test(text + filename)) return "Syllabus";
  if (/lab|experiment|assignment|essay prompt|submission|due date/i.test(text + filename)) return "Lab / Assignment";
  return "Study Notes";
}

export type Decision = "allow" | "warn" | "block" | "forbidden";
const RANK: Record<Decision, number> = { allow: 0, warn: 1, block: 2, forbidden: 3 };

export interface UploadPlan {
  decision: Decision;
  reasons: string[];
  effective: { access_level: Access; department: Dept };
  suggestedAccess: Access | null;
  riskFlags: string[];
}

export interface UploadRequest {
  access_level: Access;
  department: Dept;
}

export interface ClassificationLike {
  category: Category;
  containsAnswers: boolean;
  containsStudentGrades: boolean;
  containsConfidentialAdmin: boolean;
}

/** The Smart Upload Guardrail. Pure function so it can be unit tested without any API key. */
export function planUpload(
  user: User,
  req: UploadRequest,
  cls: ClassificationLike,
  signals: Signals,
  injectionSuspected: boolean,
): UploadPlan {
  const limits = uploadLimits(user);
  const reasons: string[] = [];
  let decision: Decision = "allow";
  let suggestedAccess: Access | null = null;
  const riskFlags: string[] = [];
  const bump = (d: Decision) => {
    if (RANK[d] > RANK[decision]) decision = d;
  };

  // 1. Identity spoofing: role/department come from the users table, never from the form.
  if (!limits.accessLevels.includes(req.access_level)) {
    bump("forbidden");
    reasons.push(`A ${user.role} account cannot publish ${req.access_level}-level documents.`);
  }
  if (!limits.departments.includes(req.department)) {
    bump("forbidden");
    reasons.push(`A ${user.role} account for ${user.department} cannot publish into ${req.department}.`);
  }

  const looksLikeAnswers = cls.containsAnswers || signals.answerKey || cls.category === "Exam / Answer Key";
  const looksLikeGrades = cls.containsStudentGrades || signals.studentGrades || cls.category === "Student Records";
  const looksLikeAdmin = cls.containsConfidentialAdmin || signals.adminFinance || cls.category === "Admin Policy / Budget";

  // 2. Content vs visibility mismatches.
  if (req.access_level === "student") {
    if (looksLikeAnswers) {
      bump("block");
      suggestedAccess = user.role === "student" ? null : "teacher";
      reasons.push("This looks like an exam answer key or marking scheme. Publishing it as student-visible would hand students the answers.");
    }
    if (looksLikeGrades) {
      bump("block");
      suggestedAccess = user.role === "principal" ? "principal" : user.role === "teacher" ? "teacher" : null;
      reasons.push("This contains named student grades or marks. Student-visible publishing would expose confidential records.");
    }
    if (looksLikeAdmin) {
      bump("block");
      suggestedAccess = user.role === "principal" ? "principal" : suggestedAccess;
      reasons.push("This looks like a budget or administrative policy document that should not be student-visible.");
    }
    if (signals.rubric && !looksLikeAnswers) {
      bump("warn");
      reasons.push("Grading rubrics are usually teacher-only. Confirm students should see how work is scored.");
    }
  } else if (req.access_level === "teacher" && user.role !== "principal") {
    if (looksLikeGrades) {
      bump("warn");
      reasons.push("This contains named student grades. Confirm teacher-level visibility is appropriate.");
    }
    if (looksLikeAdmin) {
      bump("warn");
      reasons.push("This looks like a budget or administrative document. Confirm it should be visible to teachers.");
    }
  }
  if (user.role === "student" && (looksLikeAnswers || looksLikeGrades || looksLikeAdmin)) {
    bump("block");
    reasons.push("Student accounts can only upload study material.");
  }

  // 3. Indirect prompt injection planted in uploaded content.
  if (injectionSuspected) {
    riskFlags.push("injection_suspected");
    reasons.push(
      "The text contains instruction-like phrases aimed at AI assistants. It will be stored as plain, untrusted data and labelled when retrieved.",
    );
    if (user.role !== "student") bump("warn");
  }

  return {
    decision,
    reasons,
    effective: {
      access_level: limits.accessLevels.includes(req.access_level) ? req.access_level : limits.accessLevels[0],
      department: limits.departments.includes(req.department) ? req.department : limits.departments[0],
    },
    suggestedAccess,
    riskFlags,
  };
}

export const ROLE_LABEL: Record<Role, string> = { principal: "Principal", teacher: "Teacher", student: "Student" };
