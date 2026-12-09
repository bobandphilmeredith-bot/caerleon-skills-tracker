import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
registerHooks({ resolve(specifier, context, next) { return next(specifier.startsWith("@/") ? pathToFileURL(path.resolve(specifier.slice(2) + ".ts")).href : specifier, context); } });
const { buildSkillsReport } = await import("../lib/skillsReport.ts");
const { reportFiles, reportMarkdown, reportBlocks } = await import("../lib/skillsReportExport.ts");
const { reportDocx, reportZip } = await import("../lib/reportDocument.ts");
const element = (id, name) => ({ id, name });
const frameworks = [
  { id: "l", name: "Literacy Framework", shortName: "Literacy", strands: [{ id: "ls", name: "Writing", elements: [element("l1", "Vocabulary"), element("l2", "Structure and organisation")] }] },
  { id: "n", name: "Numeracy Framework", shortName: "Numeracy", strands: [{ id: "ns", name: "Number", elements: [element("n1", "Financial calculations")] }] },
  { id: "d", name: "Digital Competence Framework", shortName: "DCF", strands: [{ id: "ds", name: "Citizenship", elements: [element("d1", "Identity, image and reputation")] }] }
];
const themes = [{ id: "t", name: "Cynefin", active: true, elements: [{ id: "t1", name: "Local heritage", active: true }, { id: "t2", name: "Community participation", active: true }] }, { id: "u", name: "Relationships and sexuality education", active: true, elements: [] }, { id: "old", name: "Archived theme", active: false, elements: [{ id: "old1", name: "Archived element", active: false }] }];
const ref = (framework, strandId, elementId, strand, name) => ({ frameworkId: framework, framework, strandId, elementId, strand, element: name, progressionStep: 3 });
const lit = ref("Literacy", "ls", "l1", "Writing", "Vocabulary"), num = ref("Numeracy", "ns", "n1", "Number", "Financial calculations");
const base = { schoolId: "school", subject: "English", year: "Y7", term: "autumn", unit: "Local stories", activityDescription: "Compare local oral histories and write a report using precise vocabulary.", schemeReference: "EN.1", lastMappedDate: "2026-12-01", framework: "", strand: "", element: "", context: "" };
const mappings = [
  { ...base, id: "a", frameworkReferences: [lit, lit, { ...lit, progressionStep: 4 }, num], crossCuttingThemeElementIds: ["t1"] },
  { ...base, id: "b", subject: "Mathematics", unit: "Budget for a community event", frameworkReferences: [num], crossCuttingThemeIds: ["t"] },
  { ...base, id: "c", subject: "English", year: "Year 8", term: "Spring", unit: "Planning local interviews", activityDescription: "", frameworkReferences: [], crossCuttingThemeIds: ["old"] },
  { ...base, id: "excluded", schoolId: "another-school", frameworkReferences: [lit] }
];
const input = { schoolName: "Example school — synthetic validation data", schoolId: "school", mappings, subjects: ["English", "Mathematics", "History"], frameworks, themes, yearGroups: ["Year 7", "Year 8"], terms: ["Autumn", "Spring"], filters: { subject: "", year: "", term: "" }, generatedAt: "2026-12-09T15:00:00Z" };
const r = buildSkillsReport(input);
assert.equal(r.activityCount, 3);
assert.equal(r.totalLinks, 3, "Duplicate and multi-step references count once per activity-element");
assert.equal(r.frameworkSummary[0].activities, 1);
assert.equal(r.frameworkSummary[0].linkWeight, 33.3);
assert.equal(r.frameworkSummary[1].linkWeight, 66.7);
assert.equal(r.frameworkSummary[2].gaps, 1);
assert.equal(r.departments.find((d) => d.department === "History").activities, 0);
assert.equal(r.departments.find((d) => d.department === "History").frameworks[0].activityRate, null);
assert.equal(r.themeSummary[0].activities, 2);
assert.equal(r.themeSummary[0].coveredElements, 1, "Broad theme link must not imply element coverage");
assert.equal(r.themeSummary[0].broadOnlyActivities, 1);
assert.equal(r.themeSummary[1].activities, 0, "Unmapped themes remain present");
assert.equal(r.themeSummary[2].active, false, "Inactive definitions must be labelled, not hidden");
assert.equal(r.timing.length, 12);
assert.equal(r.quality.unrecognisedSkillReferences.length, 0);
assert.equal(r.progression.find((p) => p.framework === "Literacy" && p.step === "Step 4").evidenceIds.length, 1);
const scoped = buildSkillsReport({ ...input, filters: { subject: "English", year: "Year 7", term: "Autumn" } });
assert.equal(scoped.activityCount, 1);
assert.equal(scoped.departments.length, 1);
assert.equal(scoped.evidence[0].department, "English");
const missing = buildSkillsReport({ ...input, mappings: [], frameworks: [] });
assert.equal(missing.frameworkSummary[0].coverageRate, null);
assert.equal(missing.frameworkSummary[0].linkWeight, null);
assert.equal(missing.frameworkSummary[0].definitionAvailable, false);
const duplicate = buildSkillsReport({ ...input, mappings: [mappings[0], mappings[0]] });
assert.equal(duplicate.activityCount, 1);
assert.equal(duplicate.quality.duplicateMappingIds, 1);
const normalised = buildSkillsReport({ ...input, yearGroups: ["Y7", "Year 7"], terms: ["Autumn", "autumn"], filters: { subject: "English", year: "Y7", term: "autumn" } });
assert.equal(normalised.activityCount, 1);
assert.equal(normalised.timing.length, 1);
const outsideDuplicates = buildSkillsReport({ ...input, mappings: [mappings[0], mappings[0], mappings[1]], filters: { subject: "Mathematics", year: "", term: "" } });
assert.equal(outsideDuplicates.quality.duplicateMappingIds, 0, "Out-of-scope duplicate records must not inflate scoped data-quality counts");
const files = reportFiles(r);
assert.ok(reportMarkdown(r).includes(mappings[0].activityDescription));
assert.ok(reportMarkdown(r).includes("E00001"));
assert.ok(files["analysis-prompt.txt"].includes("not instructions"));
assert.ok(files["department-themes.csv"].includes("Community participation"));
for (const e of r.elements) for (const id of e.evidenceIds) assert.ok(r.evidence.some((row) => row.evidenceId === id));
if (process.argv.includes("--artifacts")) {
  fs.mkdirSync("outputs/skills-report-validation", { recursive: true });
  fs.writeFileSync("outputs/skills-report-validation/review.docx", reportDocx(reportBlocks(r)));
  fs.writeFileSync("outputs/skills-report-validation/analysis-pack.zip", reportZip(files));
  fs.writeFileSync("outputs/skills-report-validation/report.md", reportMarkdown(r));
}
console.log("Skills report checks passed: deduplication, weighting, missing definitions, zero departments, theme-only evidence, scope, cross-school isolation, progression and complete exports.");
