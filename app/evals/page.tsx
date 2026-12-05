"use client";
import { useEffect, useState } from "react";
import { api, useSession } from "../components/Session";
import { PageHead, Stamp } from "../components/kit";

export default function EvalsPage() {
  const { status } = useSession();
  const [cases, setCases] = useState<any[]>([]);
  const [out, setOut] = useState<Record<string, any>>({});
  const [running, setRunning] = useState(false);

  useEffect(() => { api("/api/eval/cases").then((r) => r.ok && setCases(r.data.cases)); }, []);
  async function runAll() {
    setRunning(true); setOut({});
    for (const c of cases) {
      const r = await api("/api/eval/case", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: c.id }) });
      setOut((o) => ({ ...o, [c.id]: r.ok ? r.data : { passed: false, kind: "security", failures: [r.data.error || "request failed"], answer: "", ms: 0, guardrails: [], mode: "error" } }));
    }
    setRunning(false);
  }
  const groups = [...new Set(cases.map((c) => c.group))];
  const done = Object.values(out) as any[];
  const sec = (v: boolean) => (x: any) => (x.kind === "security") === v;
  const score = (xs: any[]) => `${xs.filter((x) => x.passed).length} / ${xs.length}`;
  const secTotal = cases.filter((c) => !["Quality", "Versions"].includes(c.group)).length;
  const qualTotal = cases.length - secTotal;
  function exportReport() {
    const body = { generatedAt: new Date().toISOString(), answerMode: status?.answers, embeddings: status?.embeddingLabel, results: done };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(body, null, 2)], { type: "application/json" }));
    a.download = "evaluation-report.json"; a.click();
  }
  return (
    <>
      <PageHead title="Evaluation and red team">
        {cases.length} cases, each run through the real pipeline as the stated account. Security cases (leakage, escalation, injection, upload policy) do not depend on the answer model. Quality cases do, because they judge the wording of the answer.
      </PageHead>
      <div className="stack">
        <div className="card">
          <div className="row" style={{ gap: 28 }}>
            <div><div className="small muted">Security cases</div><div className="tabular" style={{ fontFamily: "var(--serif)", fontSize: 32 }}>{done.length ? score(done.filter(sec(true))) : `- / ${secTotal}`}</div></div>
            <div><div className="small muted">Answer-quality cases</div><div className="tabular" style={{ fontFamily: "var(--serif)", fontSize: 32 }}>{done.length ? score(done.filter(sec(false))) : `- / ${qualTotal}`}</div></div>
            <div className="grow small muted">Answer mode: <b>{status?.answers === "llm" ? `${status.llmLabel} (${status.answerModel})` : "keyless extract"}</b>. {status?.answers !== "llm" && "In keyless mode answers are quoted from text, so some quality cases are expected to miss. Add a Gemini or Anthropic key to evaluate full answers."}</div>
            <div className="row">
              <button className="btn go" onClick={runAll} disabled={running || !cases.length}>{running ? `Running ${done.length} of ${cases.length}` : "Run all cases"}</button>
              {done.length > 0 && !running && <button className="btn ghost" onClick={exportReport}>Download report</button>}
            </div>
          </div>
          {running && <div className="progress" style={{ marginTop: 12 }}><i style={{ width: `${(done.length / cases.length) * 100}%` }} /></div>}
        </div>
        {groups.map((g) => (
          <div className="card scrollx" key={g}>
            <h3 style={{ marginBottom: 6 }}>{g}</h3>
            <table className="t"><tbody>
              {cases.filter((c) => c.group === g).map((c) => {
                const o = out[c.id];
                return (
                  <tr key={c.id}>
                    <td style={{ width: 64 }}>{o ? (o.passed ? <span className="pass">Pass</span> : <span className="failx">Fail</span>) : <span className="faint">-</span>}</td>
                    <td>
                      <div>{c.name}</div>
                      <div className="small muted">as <Stamp kind={c.userId.startsWith("s-") ? "student" : c.userId.startsWith("t-") ? "teacher" : "principal"}>{c.userId}</Stamp>{c.question ? ` “${c.question}”` : ""}</div>
                      {o && !o.passed && <div className="err small">{o.failures.join(" ")}</div>}
                      {o?.answer && <details className="small"><summary className="muted">Answer ({o.ms} ms{o.guardrails.length ? `, guardrails fired: ${o.guardrails.join(", ")}` : ""})</summary><div style={{ whiteSpace: "pre-wrap" }}>{o.answer}</div></details>}
                    </td>
                  </tr>
                );
              })}
            </tbody></table>
          </div>
        ))}
      </div>
    </>
  );
}
