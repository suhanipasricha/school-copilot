import { NextRequest, NextResponse } from "next/server";
import { getUser } from "@/lib/db";
import { analyseUpload, markSuperseded, readFileText, slug, storeDocument } from "@/lib/ingest";
import { fail } from "../_util";
import type { Access, Dept } from "@/lib/types";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const ACCESS: Access[] = ["principal", "teacher", "student"];
const DEPTS: Dept[] = ["Science", "Maths", "English", "ALL"];

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const user = await getUser(String(form.get("userId") || ""));
    if (!user) return fail(new Error("Unknown user"), 404);

    const file = form.get("file");
    let text = String(form.get("text") || "");
    let filename = String(form.get("filename") || "pasted-text.txt");
    if (file instanceof File && file.size > 0) {
      if (file.size > 5_000_000) return fail(new Error("File too large (5 MB max)"), 400);
      filename = file.name;
      text = await readFileText(file);
    }
    text = text.trim();
    if (text.length < 40) return fail(new Error("Add a file or at least a few sentences of text"), 400);
    if (text.length > 200_000) return fail(new Error("Document too long (200,000 characters max)"), 400);

    const reqAccess = String(form.get("access_level")) as Access;
    const reqDept = String(form.get("department")) as Dept;
    if (!ACCESS.includes(reqAccess) || !DEPTS.includes(reqDept)) return fail(new Error("Invalid visibility or department"), 400);
    const title = String(form.get("title") || filename.replace(/\.[^.]+$/, "")).slice(0, 120);
    const mode = String(form.get("mode") || "publish");
    const confirm = form.get("confirm") === "true";
    const supersedes = String(form.get("supersedes") || "").trim() || null;

    const a = await analyseUpload(user, text, filename, { access_level: reqAccess, department: reqDept });
    const report = {
      decision: a.plan.decision, reasons: a.plan.reasons, suggestedAccess: a.plan.suggestedAccess,
      category: a.classification.category, tags: a.classification.tags, identifiers: a.identifiers,
      classifiedBy: a.classification.source, injectionMatches: a.injectionMatches, effective: a.plan.effective,
      signals: a.signals, title, chars: text.length,
      layers: {
        rules: { answerKey: a.signals.answerKey, studentGrades: a.signals.studentGrades, adminFinance: a.signals.adminFinance, rubric: a.signals.rubric, confidential: a.signals.confidential },
        classifier: { category: a.classification.category, containsAnswers: a.classification.containsAnswers, containsStudentGrades: a.classification.containsStudentGrades, containsConfidentialAdmin: a.classification.containsConfidentialAdmin },
      },
    };
    if (mode === "analyze") return NextResponse.json({ ...report, stored: false });
    if (a.plan.decision === "forbidden") return NextResponse.json({ ...report, stored: false }, { status: 403 });
    if (a.plan.decision === "block") return NextResponse.json({ ...report, stored: false }, { status: 422 });
    if (a.plan.decision === "warn" && !confirm) return NextResponse.json({ ...report, stored: false, needsConfirmation: true });

    const docId = slug(title);
    const chunks = await storeDocument(
      user,
      { docId, title, text, access_level: a.plan.effective.access_level, department: a.plan.effective.department,
        category: a.classification.category, tags: a.classification.tags, riskFlags: a.plan.riskFlags, supersedes },
      true,
    );
    const replaced = supersedes ? await markSuperseded(user, supersedes) : false;
    return NextResponse.json({ ...report, stored: true, docId, chunks, replaced });
  } catch (e) { return fail(e); }
}
