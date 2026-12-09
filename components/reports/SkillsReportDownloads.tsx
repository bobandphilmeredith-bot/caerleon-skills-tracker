"use client";

import { useMemo, useState } from "react";
import { buildSkillsReport, displayPercent, type SkillsReportInput } from "@/lib/skillsReport";

const colours = ["#741b47", "#23694d", "#215a91"];
export function SkillsReportDownloads({ input }: { input: SkillsReportInput }) {
  const report = useMemo(() => buildSkillsReport(input), [input]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function download(kind: "word" | "markdown" | "pack") {
    setBusy(true); setMessage("Preparing your report...");
    try {
      // Load export code only when requested; leave the main report views lightweight.
      const { skillsReportDownload } = await import("@/lib/skillsReportExport");
      skillsReportDownload({ ...report, generatedAt: new Date().toISOString() }, kind);
      setMessage(kind === "pack" ? "Analysis pack downloaded. Extract the ZIP, upload report-for-chatgpt.md and use analysis-prompt.txt." : "Report downloaded.");
    } catch { setMessage("The download could not be prepared. Please try again."); }
    finally { setBusy(false); }
  }
  return <section className="space-y-6" aria-label="Complete skills and themes report">
    <div className="rounded-xl border border-[#dec9d5] bg-[#fcf8fa] p-5 sm:p-6">
      <p className="text-xs font-bold uppercase tracking-widest text-[#741b47]">Literacy, Numeracy, DCF and cross-cutting themes</p>
      <h2 className="mt-2 text-2xl font-bold">One report. A clear starting point for review.</h2>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-gray-700">See recorded gaps and concentrations across skills, strands, themes and departments. Download an editable Word review or a complete evidence report to upload to ChatGPT and develop into an SLT or departmental document.</p>
      <p className="mt-3 font-semibold text-[#571435]">{report.scope.department} · {report.scope.year} · {report.scope.term}</p>
      <p className="mt-1 text-sm text-gray-600">Uses the filters above. Includes every activity in this scope, regardless of activity searches or coverage filters on other tabs.</p>
      <div className="mt-5 grid gap-3 lg:grid-cols-3 print:hidden">
        {([
          ["word", "Download Word report", "Editable summaries, departmental reviews, complete skill and theme inventories, and an action-plan template."],
          ["markdown", "Download ChatGPT report", "One readable .md file with the report and every activity description. Upload it directly to ChatGPT."],
          ["pack", "Download full analysis pack", "Word + ChatGPT report + evidence CSVs + structured data + a ready-to-use analysis prompt, in a ZIP."]
        ] as const).map(([kind, label, detail]) => <div key={kind} className="flex flex-col rounded-lg border border-gray-200 bg-white p-4"><button type="button" className={`btn focus-ring ${kind === "word" ? "btn-primary" : "btn-secondary"}`} disabled={busy} onClick={() => void download(kind)}>{label}</button><p className="mt-3 text-sm leading-6 text-gray-600">{detail}</p></div>)}
      </div>
      <p className="mt-3 text-sm text-gray-600">Files are downloaded to your device; nothing is sent to ChatGPT automatically. Check free-text notes before sharing.</p>
      {message && <p role="status" className="mt-3 text-sm font-semibold">{message}</p>}
    </div>
    {!report.activityCount && <p role="status" className="border-l-4 border-amber-500 pl-3">No recorded activities in this scope. Downloads will show the definitions and recorded gaps, with unavailable percentages marked N/A.</p>}
    {report.frameworkSummary.some((f) => !f.definitionAvailable) && <p role="status" className="border-l-4 border-amber-500 pl-3">Some framework definitions are unavailable. Coverage is marked unavailable, and weighting across all three skills may be incomplete.</p>}
    <section><h3 className="text-lg font-bold">Where the mapping is concentrated</h3><p className="mt-1 text-sm text-gray-600">Weighting is the share of distinct activity-to-element links, not lesson time. Activity reach can overlap across frameworks.</p>
      <div className="mt-4 grid gap-4 md:grid-cols-3">{report.frameworkSummary.map((f, i) => <article key={f.framework} className="rounded-lg border border-gray-200 p-4">
        <h4 className="font-bold" style={{ color: colours[i] }}>{f.framework}</h4><p className="mt-2 text-3xl font-bold">{displayPercent(f.linkWeight)}</p><p className="text-sm text-gray-600">of recorded skill-element links</p>
        <div className="my-3 h-2 overflow-hidden rounded bg-gray-100" aria-hidden="true"><div className="h-full rounded" style={{ width: `${f.linkWeight ?? 0}%`, backgroundColor: colours[i] }} /></div>
        <p className="text-sm">{f.activities} activities ({displayPercent(f.activityRate)} reach)</p><p className="mt-1 text-sm">{f.definitionAvailable ? `${f.coveredElements} / ${f.totalElements} elements covered; ${f.gaps} without evidence` : "Element coverage unavailable"}</p>
      </article>)}</div>
    </section>
    <section><h3 className="text-lg font-bold">Department comparison</h3><p className="mt-1 text-sm text-gray-600">Distinct activities per framework. Zero means none recorded. Counts are not adjusted for department size or timetable allocation.</p><div className="overflow-x-auto"><table className="review-table mt-3"><thead><tr><th>Department</th><th>All activities</th><th>Literacy</th><th>Numeracy</th><th>DCF</th><th>Active themes represented</th></tr></thead><tbody>{report.departments.map((d) => <tr key={d.department}><th scope="row">{d.department}</th><td>{d.activities}</td>{d.frameworks.map((f) => <td key={f.framework}>{f.activities}</td>)}<td>{d.themes.filter((t) => t.active && t.activities).length} / {d.themes.filter((t) => t.active).length || "unavailable"}</td></tr>)}</tbody></table></div></section>
    <section><h3 className="text-lg font-bold">All cross-cutting themes</h3><div className="overflow-x-auto"><table className="review-table mt-3"><thead><tr><th>Theme</th><th>Activities</th><th>Active elements covered</th><th>Departments represented</th></tr></thead><tbody>{report.themeSummary.map((t) => <tr key={t.id}><th scope="row">{t.theme}{!t.active && " (inactive)"}</th><td>{t.activities}</td><td>{t.totalElements ? `${t.coveredElements} / ${t.totalElements}` : "No active definitions"}</td><td>{t.departments.join(", ") || "None recorded"}</td></tr>)}</tbody></table></div>{!report.themeSummary.length && <p>No theme definitions are available. Theme coverage cannot be calculated.</p>}</section>
    <details className="rounded-lg border border-gray-200 p-4"><summary className="cursor-pointer font-bold">How to turn this into a fuller SLT or department document</summary><ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6"><li>Set the scope above. Use all subjects for a whole-school review, or select a department.</li><li>Download the full analysis pack and extract it.</li><li>Upload report-for-chatgpt.md to ChatGPT and paste analysis-prompt.txt. Add the CSVs or report-data.json for further calculations.</li><li>Ask for an executive summary, evidence-based department reviews and a prioritised action plan. Verify conclusions with staff before sharing.</li></ol></details>
  </section>;
}
