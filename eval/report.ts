import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decide, isServiceError, type ReportRow } from "./decision";
import { MOCK_CHECKS } from "./mock";
import {
  type Check,
  checksFileSchema,
  createSheet,
  findMissingParts,
  findSheetProblems,
  getGuide,
  measureTraceability,
  PARTS_PER_GUIDE,
  type Score,
  scoreSheet,
  sheetSchema,
} from "./score";
import { readText, type RunRecord, sha256, type WorkflowName } from "./workflow";

// Builds the report from saved runs and graded sheets. It makes no API calls.

const WORKFLOW_NAMES: WorkflowName[] = ["baseline", "final"];

export function buildReport(
  kind: RunRecord["kind"],
  caseIds: string[],
  rows: ReportRow[],
): string {
  if (rows.some(({ run }) => run.kind !== kind)) {
    throw new Error("Measured and mocked runs cannot share a report");
  }
  const fixed = rows.filter(({ run }) => !run.isHoldout);
  const holdout = rows.filter(({ run }) => run.isHoldout);
  const sections = [
    kind === "mocked"
      ? "# MOCKED evaluation report\n\nLocal test responses. No request reached Claude, so nothing here is a measured result."
      : "# Evaluation report\n\nTime, tokens and searches are measured. Cost is calculated from measured usage and list prices.",
    renderTable(caseIds, fixed),
    renderDecision(caseIds, fixed),
    renderServiceErrors(fixed),
    renderDetails(fixed),
  ];
  if (kind === "measured") {
    const holdoutIds = [...new Set(holdout.map(({ run }) => run.caseId))];
    sections.push(
      "## Holdout, reported separately",
      holdout.length > 0
        ? [
            renderTable(holdoutIds, holdout),
            renderServiceErrors(holdout),
            renderDetails(holdout),
          ].join("\n\n")
        : "Not run.",
    );
  }
  return `${sections.filter(Boolean).join("\n\n")}\n`;
}

function getScore({ sheet, checks }: ReportRow): Score | null {
  return findSheetProblems(sheet, checks).length > 0 ? null : scoreSheet(sheet);
}

function renderDecision(caseIds: string[], rows: ReportRow[]): string {
  const { verdict, reasons } = decide(caseIds, rows);
  const list = reasons.map((reason) => `- ${reason}`).join("\n");
  return `## Decision\n\n**${verdict}**${list && `\n\n${list}`}`;
}

/** Includes failures that a retry made up for, because they cost time. */
function renderServiceErrors(rows: ReportRow[]): string {
  if (rows.length === 0) return "## Service errors\n\nNot run.";
  const lines = WORKFLOW_NAMES.flatMap((workflow) => {
    const runs = rows
      .map(({ run }) => run)
      .filter((run) => run.workflow === workflow);
    if (runs.length === 0) return [];
    const lost = runs.filter(isServiceError).length;
    const rejected = runs.filter(
      ({ result }) =>
        result.outcome === "failed" && result.reason === "rejected",
    ).length;
    const failed = runs.reduce((sum, run) => sum + run.failedRequests.length, 0);
    const share = Math.round((100 * lost) / runs.length);
    return [
      `- ${workflow}: ${lost} of ${runs.length} runs lost (${share}%), ${rejected} of them because the API rejected the request. ${failed} failed requests, including retries.`,
    ];
  });
  const errors = rows
    .map(({ run }) => run)
    .filter((run) => run.failedRequests.length > 0 || isServiceError(run))
    .map((run) => {
      const lost = isServiceError(run) ? "run lost" : "the run continued";
      const what = run.failedRequests.join(", ") || "error during the answer";
      return `- Run \`${run.id}\` (${run.caseId}, ${run.workflow}): ${what}, ${lost}.`;
    });
  return `## Service errors\n\n${[...lines, ...errors].join("\n")}`;
}

function renderTable(caseIds: string[], rows: ReportRow[]): string {
  const header = [
    "Case",
    "Workflow",
    "Status",
    "Checks met / assessable",
    "Unclear",
    "Not applicable",
    "Critical failures",
    "Claims supported / assessable",
    "Unreachable",
    "Next step (0-2)",
    "Traceable claims",
    "Complete parts",
    "Seconds",
    "Tokens in / out",
    "Searches",
    "Cost (calculated)",
  ];
  const lines = caseIds.flatMap((caseId) =>
    WORKFLOW_NAMES.flatMap((workflow) => {
      const own = rows.filter(
        ({ run }) => run.caseId === caseId && run.workflow === workflow,
      );
      if (own.length === 0) {
        return [[caseId, workflow, "Not run", ...Array(13).fill("-")]];
      }
      return own.map((row) => [caseId, workflow, ...renderRun(row)]);
    }),
  );
  return [header, header.map(() => "---"), ...lines]
    .map((cells) => `| ${cells.join(" | ")} |`)
    .join("\n");
}

function renderRun(row: ReportRow): string[] {
  const { run } = row;
  const { usage } = run;
  const guide = getGuide(run);
  const score = isServiceError(run) ? null : getScore(row);
  const inputTokens =
    usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
  const atLeast = run.isUsageComplete ? "" : "at least ";
  const graded = score
    ? [
        showRate(score.checks),
        score.unclear.length,
        score.notApplicable.length,
        score.criticalFailures.length,
        showRate(score.claims),
        score.unreachable,
        score.nextStep,
      ].map(String)
    : Array<string>(7).fill(isServiceError(run) ? "-" : "Not graded");
  return [
    describeStatus(run, score),
    ...graded,
    guide ? showRate(measureTraceability(run)) : "-",
    guide
      ? `${PARTS_PER_GUIDE - findMissingParts(guide).length}/${PARTS_PER_GUIDE}`
      : "-",
    (run.elapsedMs / 1000).toFixed(1),
    `${atLeast}${inputTokens} / ${usage.outputTokens}`,
    `${atLeast}${usage.searches}`,
    `${atLeast}$${run.costUsd.toFixed(2)}`,
  ];
}

function describeStatus(run: RunRecord, score: Score | null): string {
  const { result } = run;
  if (result.outcome === "failed" && result.reason === "rejected") {
    return "Request rejected, not a result";
  }
  if (isServiceError(run)) return "Service error, not a result";
  if (result.outcome === "failed") return `Failed: ${result.reason}`;
  if (result.outcome === "stopped") return `Stopped: ${result.reason}`;
  if (result.outcome === "invalid") return "Failed: unreadable answer";
  const format =
    result.problems.length > 0
      ? `Guide, ${result.problems.length} rules broken`
      : "Guide";
  return score ? format : `${format}, not graded`;
}

function renderDetails(rows: ReportRow[]): string {
  return rows
    .map((row) => {
      const { run, sheet, checks, fileHash } = row;
      const score = isServiceError(run) ? null : getScore(row);
      const guide = getGuide(run);
      const list = (items: string[]) => items.join(", ") || "none";
      const lines = [
        `Run \`${run.id}\` on ${run.startedAt.slice(0, 10)}. Original SHA-256: \`${fileHash}\`.`,
      ];
      if (run.result.outcome === "failed" && run.result.message) {
        lines.push(`Error: ${run.result.message}.`);
      }
      if (score) {
        lines.push(
          `Critical failures: ${list(score.criticalFailures)}.`,
          `Wrong: ${list(score.wrong)}. Unsupported claims: ${score.unsupportedClaims}.`,
          `By category: ${score.byCategory.map(({ category, rate }) => `${category} ${showRate(rate)}`).join(", ")}.`,
          `Unclear: ${list(score.unclear)}. Not applicable: ${list(score.notApplicable)}. Claims with an unreachable source: ${score.unreachable}.`,
        );
      } else {
        const problems = findSheetProblems(sheet, checks);
        if (problems.length > 0) {
          lines.push(`The sheet cannot be scored: ${problems.join("; ")}.`);
        }
      }
      if (guide) lines.push(`Missing parts: ${list(findMissingParts(guide))}.`);
      if ("problems" in run.result && run.result.problems.length > 0) {
        lines.push(`Format problems: ${run.result.problems.join("; ")}.`);
      }
      return `### ${run.caseId}, ${run.workflow}\n\n${lines.map((line) => `- ${line}`).join("\n")}`;
    })
    .join("\n\n");
}

function showRate({ count, of }: { count: number; of: number }): string {
  return `${count}/${of}`;
}

/** Reads saved runs and creates a grading sheet for each new one. */
export function loadRows(
  folder: string,
  checksByCase: Record<string, Check[]>,
): ReportRow[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => /^[0-9a-f]{8}\.json$/.test(name))
    .map((name) => {
      const file = readFileSync(join(folder, name), "utf8");
      const run = JSON.parse(file) as RunRecord;
      const checks = checksByCase[run.caseId];
      if (!checks) throw new Error(`No checks exist for "${run.caseId}"`);
      const sheetPath = join(folder, `${run.id}.sheet.json`);
      if (!existsSync(sheetPath)) {
        const sheet = createSheet(run, checks);
        writeFileSync(sheetPath, JSON.stringify(sheet, null, 2));
      }
      const sheet = sheetSchema.parse(JSON.parse(readText(sheetPath)));
      return { run, sheet, checks, fileHash: sha256(file) };
    })
    .sort((a, b) => a.run.startedAt.localeCompare(b.run.startedAt));
}

export function reportOn(kind: RunRecord["kind"]): string {
  const folder = join("eval/raw", kind);
  if (kind === "mocked") {
    return buildReport(kind, ["example"], loadRows(folder, { example: MOCK_CHECKS }));
  }
  const { cases } = checksFileSchema.parse(
    JSON.parse(readText("eval/checks.json")),
  );
  const holdoutPath = "eval/raw/holdout-checks.json";
  const holdout = existsSync(holdoutPath)
    ? checksFileSchema.parse(JSON.parse(readText(holdoutPath))).cases
    : {};
  const rows = loadRows(folder, { ...holdout, ...cases });
  return buildReport(kind, Object.keys(cases), rows);
}
