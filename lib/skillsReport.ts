import { buildProvisionReport, progressionLabel, type ProvisionFilters } from "@/lib/provision";
import { compareTerms, compareYear, formatMappingDescription, formatMappingTitle, reportFrameworks, unique, normaliseYear, normalisePlanningTerm } from "@/lib/reporting";
import { frameworkMatches } from "@/lib/mappingFrameworks";
import type { CrossCuttingTheme, FrameworkDefinition, MappingEntry } from "@/lib/types";

export type SkillsReportInput = {
  schoolName: string; schoolId: string; mappings: MappingEntry[]; subjects: string[];
  frameworks: FrameworkDefinition[]; themes: CrossCuttingTheme[];
  yearGroups: string[]; terms: string[]; filters: ProvisionFilters; generatedAt?: string;
};
export const percentage = (part: number, total: number): number | null => total ? Math.round(part / total * 1000) / 10 : null;
export const displayPercent = (value: number | null) => value === null ? "N/A" : `${value.toFixed(1)}%`;
const canonical = (name: string) => reportFrameworks.find((f) => frameworkMatches(name, f));

export function buildSkillsReport(input: SkillsReportInput) {
  const filters = { ...input.filters, year: normaliseYear(input.filters.year), term: normalisePlanningTerm(input.filters.term) };
  // Explicit school IDs are checked again at the export boundary. Legacy rows use the already scoped provider.
  const mappings = input.mappings.filter((m) => !m.schoolId || m.schoolId === input.schoolId);
  const frameworks = input.frameworks.filter((f) => canonical(f.shortName || f.name));
  const provision = buildProvisionReport(mappings, input.subjects, frameworks,
    input.themes.map((t) => ({ ...t, active: true, elements: t.elements?.map((e) => ({ ...e, active: true })) })), filters);
  const sorted = [...provision.entries].sort((a, b) => a.mapping.subject.localeCompare(b.mapping.subject) || compareYear(a.mapping.year, b.mapping.year) || compareTerms(a.mapping.term, b.mapping.term) || a.mapping.id.localeCompare(b.mapping.id));
  const evidence = sorted.map((entry, i) => ({
    evidenceId: `E${String(i + 1).padStart(5, "0")}`, mappingId: entry.mapping.id,
    department: entry.mapping.subject || "Unassigned department", year: entry.mapping.year || "Not recorded", term: entry.mapping.term || "Not recorded",
    scheme: entry.mapping.schemeReference, title: formatMappingTitle(entry.mapping), description: formatMappingDescription(entry.mapping),
    notes: unique([entry.mapping.note ?? "", entry.mapping.crossCuttingThemeNotes ?? ""]).join("\n"), lastUpdated: entry.mapping.lastMappedDate,
    skills: Array.from(new Map(entry.frameworkRefs.map((r) => [JSON.stringify([r.frameworkId, r.framework, r.strandId, r.strand, r.elementId, r.element, r.progressionReference, r.progressionStep, r.descriptor, r.notes]), { ...r, framework: canonical(r.frameworkShortName || r.framework) || r.framework }])).values()),
    themes: entry.themeItems
  }));
  const evidenceByMapping = new Map(evidence.map((e) => [e.mappingId, e.evidenceId]));
  const elements = provision.coverage.map((item, i) => ({
    elementKey: `S${String(i + 1).padStart(4, "0")}`, framework: canonical(item.framework)!, strand: item.strand, element: item.element,
    activities: item.entries.length, departments: item.subjects, years: item.years, terms: item.terms,
    evidenceIds: item.entries.map((e) => evidenceByMapping.get(e.mapping.id)!),
    status: item.entries.length === 0 ? "No recorded evidence" : item.subjects.length === 1 ? "One department only" : "Multiple departments"
  }));
  const totalLinks = elements.reduce((sum, e) => sum + e.activities, 0);
  const frameworkSummary = reportFrameworks.map((framework) => {
    const rows = elements.filter((e) => e.framework === framework);
    const activities = evidence.filter((e) => e.skills.some((s) => s.framework === framework)).length;
    const links = rows.reduce((sum, e) => sum + e.activities, 0);
    return { framework, definitionAvailable: rows.length > 0, activities, activityRate: percentage(activities, evidence.length),
      links, linkWeight: percentage(links, totalLinks), coveredElements: rows.filter((r) => r.activities > 0).length,
      totalElements: rows.length, coverageRate: percentage(rows.filter((r) => r.activities > 0).length, rows.length),
      gaps: rows.filter((r) => !r.activities).length, singleDepartmentElements: rows.filter((r) => r.departments.length === 1).length };
  });
  const strands = unique(elements.map((e) => `${e.framework}\u0000${e.strand}`)).map((key) => {
    const rows = elements.filter((e) => `${e.framework}\u0000${e.strand}` === key);
    const links = rows.reduce((sum, e) => sum + e.activities, 0);
    const total = frameworkSummary.find((f) => f.framework === rows[0].framework)!.links;
    return { framework: rows[0].framework, strand: rows[0].strand, links, withinFrameworkWeight: percentage(links, total),
      coveredElements: rows.filter((e) => e.activities).length, totalElements: rows.length, gaps: rows.filter((e) => !e.activities).length };
  });
  const themeSummary = provision.themeCoverage.map((item) => {
    const original = input.themes.find((t) => t.id === item.theme.id)!;
    const ids = item.entries.map((e) => evidenceByMapping.get(e.mapping.id)!);
    const detail = item.elements.map((el, index) => ({ name: el.name, active: original.elements?.[index]?.active ?? true,
      activities: el.entries.length, evidenceIds: el.entries.map((e) => evidenceByMapping.get(e.mapping.id)!) }));
    return { id: original.id, theme: original.name, active: original.active, activities: ids.length, activityRate: percentage(ids.length, evidence.length),
      departments: item.subjects, evidenceIds: ids, elements: detail,
      broadOnlyActivities: item.entries.filter((entry) => !detail.some((el) => el.evidenceIds.includes(evidenceByMapping.get(entry.mapping.id)!))).length,
      coveredElements: detail.filter((el) => el.active && el.activities > 0).length, totalElements: detail.filter((el) => el.active).length };
  });
  const departments = unique([...provision.subjectRows.map((r) => r.subject || "Unassigned department"), ...evidence.map((e) => e.department)]).sort().map((department) => {
    const entries = evidence.filter((e) => e.department === department);
    const ids = new Set(entries.map((e) => e.evidenceId));
    const summaries = frameworkSummary.map((f) => {
      const rows = elements.filter((e) => e.framework === f.framework);
      const activities = entries.filter((e) => e.skills.some((s) => s.framework === f.framework)).length;
      const gaps = rows.filter((r) => !r.evidenceIds.some((id) => ids.has(id)));
      return { framework: f.framework, activities, activityRate: percentage(activities, entries.length),
        contributionToScope: percentage(activities, f.activities), coveredElements: rows.length - gaps.length, totalElements: rows.length,
        gapKeys: gaps.map((g) => g.elementKey), links: rows.reduce((sum, r) => sum + r.evidenceIds.filter((id) => ids.has(id)).length, 0) };
    });
    const departmentLinks = summaries.reduce((sum, f) => sum + f.links, 0);
    return { department, activities: entries.length, shareOfScope: percentage(entries.length, evidence.length),
      frameworks: summaries.map((f) => ({ ...f, linkWeight: percentage(f.links, departmentLinks) })),
      themes: themeSummary.map((t) => ({ theme: t.theme, active: t.active, activities: t.evidenceIds.filter((id) => ids.has(id)).length,
        coveredElements: t.elements.filter((el) => el.active && el.evidenceIds.some((id) => ids.has(id))).length, totalElements: t.totalElements,
        gapElements: t.elements.filter((el) => el.active && !el.evidenceIds.some((id) => ids.has(id))).map((el) => el.name) })),
      evidenceIds: entries.map((e) => e.evidenceId) };
  });
  const years = filters.year ? [filters.year] : unique([...input.yearGroups.map(normaliseYear), ...evidence.map((e) => e.year)]).sort(compareYear);
  const terms = filters.term ? [filters.term] : unique([...input.terms.map(normalisePlanningTerm), ...evidence.map((e) => e.term)]).sort(compareTerms);
  const timing = departments.flatMap((d) => years.flatMap((year) => terms.map((term) => {
    const entries = evidence.filter((e) => e.department === d.department && e.year === year && e.term === term);
    return { department: d.department, year, term, activities: entries.length,
      skills: reportFrameworks.map((framework) => ({ framework, activities: entries.filter((e) => e.skills.some((s) => s.framework === framework)).length })),
      themes: themeSummary.map((t) => ({ theme: t.theme, activities: entries.filter((e) => t.evidenceIds.includes(e.evidenceId)).length })) };
  })));
  const progression = reportFrameworks.flatMap((framework) => ["Step 1", "Step 2", "Step 3", "Step 4", "Step 5", "Bridging", "Unspecified"].map((step) => ({
    framework, step, evidenceIds: evidence.filter((e) => e.skills.some((s) => s.framework === framework && progressionLabel(s) === step)).map((e) => e.evidenceId)
  })));
  const quality = {
    duplicateMappingIds: mappings.filter((m) => evidenceByMapping.has(m.id)).length - evidence.length,
    missingDescriptions: evidence.filter((e) => !e.description.trim()).map((e) => e.evidenceId),
    missingTiming: provision.missingTiming.map((e) => evidenceByMapping.get(e.mapping.id)!),
    noSkillsOrThemes: evidence.filter((e) => !e.skills.length && !e.themes.length).map((e) => e.evidenceId),
    unrecognisedSkillReferences: evidence.flatMap((e) => e.skills.filter((s) => !frameworks.some((f) => frameworkMatches(f.shortName || f.name, s.framework) && f.strands.some((strand) => (strand.id && s.strandId ? strand.id === s.strandId : strand.name.trim().toLowerCase() === s.strand.trim().toLowerCase()) && strand.elements.some((el) => el.id && s.elementId ? el.id === s.elementId : el.name.trim().toLowerCase() === s.element.trim().toLowerCase())))).map((s) => ({ evidenceId: e.evidenceId, framework: s.framework, strand: s.strand, element: s.element }))),
    unresolvedThemes: evidence.filter((e) => e.themes.some((t) => !input.themes.some((theme) => (theme.id === t.themeId || theme.name === t.theme) && (!t.elementId && !t.element || theme.elements?.some((el) => el.id === t.elementId || el.name === t.element))))).map((e) => e.evidenceId)
  };
  return {
    schemaVersion: "1.0", schoolName: input.schoolName, schoolId: input.schoolId, generatedAt: input.generatedAt ?? new Date().toISOString(),
    scope: { department: filters.subject || "Whole school", year: filters.year || "All year groups", term: filters.term || "All terms", academicYear: "Not recorded in source data" },
    latestPlanUpdate: provision.lastUpdated, activityCount: evidence.length, totalLinks,
    frameworkSummary, strands, elements, themeSummary, departments, timing, progression, quality, evidence,
    methodology: [
      "Source: saved curriculum mappings and current school framework/theme definitions. Department means the subject recorded against a mapping.",
      "The export respects the selected department, year group and term. Whole-school reports include every permitted configured subject, including those with no recorded plans. Department exports contain only the selected department.",
      "Activity count uses distinct mapping IDs; repeated IDs are counted once (last supplied row wins). Repeated references to the same element in one activity count once in element totals and weighting, even across progression steps.",
      "Activity rate = activities linked to a framework or theme / all distinct activities in the selected scope. Activities can cover several skills and themes, so these percentages can sum to more than 100%.",
      "Link weighting = distinct activity-to-defined-skill-element links for a framework / all such links across Literacy, Numeracy and DCF. Strand weighting uses the framework's links as its denominator. Unresolved references are excluded from link weighting and listed as data-quality issues.",
      "Coverage = defined elements with at least one activity / all currently defined elements. Missing definitions are unavailable, never 0% coverage. Zero activities means no recorded evidence, not proof that content is not taught.",
      "Department contribution = that department's activities for a framework / the selected scope's activities for that framework. It is not adjusted for timetable allocation, cohort size or department size; it is not a performance ranking.",
      "Theme-only links count towards the theme, never automatically towards every element. All configured themes and elements appear; inactive definitions are labelled and excluded from active-element denominators.",
      "Timing grids include zero-record cells for configured year groups and terms. Confirm which departments actually teach each cohort before treating an empty cell as a gap. Progression counts are distinct activities per step; bridging and unspecified references are separate, and an activity can appear at several steps.",
      "Records have no academic-year field. This is a snapshot of all saved plans in scope, not a verified single-year audit or change-over-time comparison.",
      "Counts describe recorded planned opportunities, not lesson hours, delivery quality, pupil attainment, mastery or compliance. No equal weighting target is assumed. Check schemes, pupil work and staff explanations before making judgements."
    ]
  };
}
export type SkillsReport = ReturnType<typeof buildSkillsReport>;
